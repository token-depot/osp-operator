//go:build windows

// Fixed Windows service entry. No configurable shell or command line.
package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/svc"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
	"unsafe"
)

var edition string // Set only by the Mainnet installer build.
var kernel = windows.NewLazySystemDLL("kernel32.dll")

type service struct{ name, root string }

func checkFiles(root string) error {
	b, err := os.ReadFile(filepath.Join(root, "integrity.json"))
	if err != nil {
		return err
	}
	pins := map[string]string{}
	if err = json.Unmarshal(b, &pins); err != nil {
		return err
	}
	for rel, want := range pins {
		if !filepath.IsLocal(rel) {
			return fmt.Errorf("bad path")
		}
		f, err := os.Open(filepath.Join(root, rel))
		if err != nil {
			return err
		}
		hash := sha256.New()
		_, err = io.Copy(hash, f)
		f.Close()
		if err != nil || hex.EncodeToString(hash.Sum(nil)) != want {
			return fmt.Errorf("package integrity")
		}
	}
	return nil
}
func command(s service, home string) *exec.Cmd {
	if edition == "mainnet" && s.name != "osp-node-mainnet" {
		return nil
	}
	netID := "mainnet"
	port := "381"
	opts := []string{}
	if strings.HasSuffix(s.name, "-testnet-10") {
		netID = "testnet-10"
		port = "382"
		opts = []string{"--testnet", "--netsuffix=10"}
	}
	if s.name == "osp-node-"+netID {
		args := append(opts, "--appdir="+home, "--listen=127.0.0.1:"+port+"11", "--maxinpeers=0", "--outpeers=5",
			"--disable-upnp", "--nogrpc", "--rpclisten-borsh=127.0.0.1:"+port+"10", "--utxoindex", "--covenant-index", "--nologfiles")
		return exec.Command(filepath.Join(s.root, "kaspad.exe"), args...)
	}
	if s.name == "osp-indexer-"+netID {
		return exec.Command(filepath.Join(s.root, "node.exe"), filepath.Join(s.root, "index", "managed.mjs"), "run", netID)
	}
	return nil
}
func (s service) Execute(_ []string, in <-chan svc.ChangeRequest, out chan<- svc.Status) (bool, uint32) {
	out <- svc.Status{State: svc.StartPending, WaitHint: 45000}
	home, err := storage(s)
	if err != nil {
		return true, 21
	}
	cmd := command(s, home)
	if cmd == nil || checkFiles(s.root) != nil {
		return true, 1
	}
	sys, err := windows.GetSystemDirectory()
	if err != nil {
		return true, 2
	}
	cmd.Dir = home
	// Kaspad 2.3.0 calls dirs::data_local_dir() even with an explicit
	// --appdir. Preserve this service account's real Windows profile and
	// known folders. Never point USERPROFILE at the chain database.
	profile, err := windows.KnownFolderPath(windows.FOLDERID_Profile, 0)
	if err != nil || !filepath.IsAbs(profile) {
		return true, 16
	}
	local, err := windows.KnownFolderPath(windows.FOLDERID_LocalAppData, windows.KF_FLAG_CREATE)
	if err != nil || !filepath.IsAbs(local) {
		return true, 17
	}
	roaming, err := windows.KnownFolderPath(windows.FOLDERID_RoamingAppData, windows.KF_FLAG_CREATE)
	if err != nil || !filepath.IsAbs(roaming) {
		return true, 18
	}
	cmd.Env = []string{"SystemRoot=" + filepath.Dir(sys), "PATH=" + sys, "TEMP=" + home, "TMP=" + home,
		"WINDIR=" + filepath.Dir(sys), "SystemDrive=" + filepath.VolumeName(sys),
		"USERPROFILE=" + profile, "APPDATA=" + roaming, "LOCALAPPDATA=" + local}
	logpath := filepath.Join(home, "service.log")
	if st, err := os.Stat(logpath); err == nil && st.Size() >= 4<<20 {
		if os.Rename(logpath, logpath+".previous") != nil {
			return true, 3
		}
	}
	log, err := os.OpenFile(logpath, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0600)
	if err != nil {
		return true, 4
	}
	defer log.Close()
	// One private service console. Send Ctrl-C only after checking its two PIDs.
	if r, _, _ := kernel.NewProc("AllocConsole").Call(); r == 0 {
		return true, 5
	}
	defer kernel.NewProc("FreeConsole").Call()
	// Bind this service and future children before starting the worker. No
	// orphan can keep a database open if the service host unexpectedly exits.
	job, err := windows.CreateJobObject(nil, nil)
	if err != nil {
		return true, 13
	}
	// Only the host owns this non-inheritable handle. The kernel closes it on
	// host exit, after svc.Run has reported its final state to the SCM.
	var limit windows.JOBOBJECT_EXTENDED_LIMIT_INFORMATION
	limit.BasicLimitInformation.LimitFlags = windows.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
	if _, err = windows.SetInformationJobObject(job, windows.JobObjectExtendedLimitInformation,
		uintptr(unsafe.Pointer(&limit)), uint32(unsafe.Sizeof(limit))); err != nil {
		return true, 14
	}
	if err = windows.AssignProcessToJobObject(job, windows.CurrentProcess()); err != nil {
		return true, 15
	}
	writer := &limitedLog{file: log}
	cmd.Stdout = writer
	cmd.Stderr = writer
	if err = cmd.Start(); err != nil {
		fmt.Fprintln(log, err)
		return true, 6
	}
	if r, _, _ := kernel.NewProc("SetConsoleCtrlHandler").Call(0, 1); r == 0 {
		return true, 7
	}
	done := make(chan error, 1)
	go func() { done <- cmd.Wait() }()
	state := svc.Status{State: svc.Running, Accepts: svc.AcceptStop | svc.AcceptPreShutdown}
	out <- state
	for {
		select {
		case <-done:
			return true, 8
		case event := <-in:
			switch event.Cmd {
			case svc.Interrogate:
				out <- state
			case svc.Stop, svc.PreShutdown, svc.Shutdown:
				out <- svc.Status{State: svc.StopPending, WaitHint: 120000}
				var ids [4]uint32
				n, _, _ := kernel.NewProc("GetConsoleProcessList").Call(uintptr(unsafe.Pointer(&ids[0])), 4)
				pid, self := uint32(cmd.Process.Pid), uint32(os.Getpid())
				if n != 2 || !((ids[0] == pid && ids[1] == self) || (ids[1] == pid && ids[0] == self)) {
					return true, 9
				}
				if err = windows.GenerateConsoleCtrlEvent(0, 0); err != nil {
					return true, 10
				}
				tick := time.NewTicker(5 * time.Second)
				defer tick.Stop()
				deadline := time.After(115 * time.Second)
				for seq := uint32(1); ; seq++ {
					select {
					case <-tick.C:
						out <- svc.Status{State: svc.StopPending, CheckPoint: seq, WaitHint: 120000}
					case <-in:
						out <- svc.Status{State: svc.StopPending, CheckPoint: seq, WaitHint: 120000}
					case err = <-done:
						if err != nil && cmd.ProcessState.ExitCode() != -1073741510 && cmd.ProcessState.ExitCode() != 130 {
							return true, 11
						}
						return false, 0
					case <-deadline:
						return true, 12
					}
				}
			}
		}
	}
}
func main() {
	if len(os.Args) == 4 && os.Args[1] == "publish" {
		if publishMove(os.Args[2], os.Args[3]) {
			return
		}
		os.Exit(23)
	}
	if len(os.Args) >= 3 && (os.Args[1] == "query" || os.Args[1] == "private") {
		exe, e := os.Executable()
		if e != nil {
			os.Exit(1)
		}
		s := service{os.Args[2], filepath.Dir(exe)}
		if command(s, "") == nil {
			os.Exit(1)
		}
		if len(os.Args) == 3 && os.Args[1] == "query" && query(s) == nil {
			return
		}
		if len(os.Args) == 4 && os.Args[1] == "private" && private(s, os.Args[3]) {
			return
		}
		os.Exit(22)
	}
	if len(os.Args) == 6 && os.Args[1] == "prepare" {
		if _, e := inspect(service{os.Args[2], ""}, location{os.Args[3], os.Args[4], os.Args[5], ""}, true); e != nil {
			os.Exit(21)
		}
		return
	}
	if len(os.Args) == 3 && os.Args[1] == "check" {
		exe, e := os.Executable()
		if e != nil {
			os.Exit(1)
		}
		if _, e = storage(service{os.Args[2], filepath.Dir(exe)}); e != nil {
			os.Exit(21)
		}
		return
	}

	if len(os.Args) != 2 {
		os.Exit(1)
	}
	ok, e := svc.IsWindowsService()
	if e != nil || !ok {
		os.Exit(1)
	}
	exe, e := os.Executable()
	if e != nil {
		os.Exit(1)
	}
	s := service{os.Args[1], filepath.Dir(exe)}
	if command(s, "") == nil || svc.Run(s.name, s) != nil {
		os.Exit(1)
	}
}
