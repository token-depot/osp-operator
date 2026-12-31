//go:build windows

package main

import (
	"encoding/json"
	"errors"
	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/svc"
	"golang.org/x/sys/windows/svc/mgr"
	"os"
	"path/filepath"
	"strings"
	"unsafe"
)

// Data files must be regular objects in this service's protected tree.
// Query the child token directly, without starting PowerShell or inheriting
// that process's application-specific environment.
func private(s service, path string) bool {
	if !strings.HasPrefix(s.name, "osp-indexer-") {
		return false
	}
	root, err := storage(s)
	if err != nil {
		return false
	}
	rel, err := filepath.Rel(root, path)
	if err != nil || !filepath.IsLocal(rel) || !filepath.IsAbs(path) {
		return false
	}
	sid, _, _, err := windows.LookupSID("", "NT SERVICE\\"+s.name)
	if err != nil {
		return false
	}
	me, err := windows.GetCurrentProcessToken().GetTokenUser()
	if err != nil || me.User.Sid.String() != sid.String() {
		return false
	}
	if rel == "." {
		return true
	}
	cur := root
	for _, part := range strings.Split(rel, "\\") {
		cur = filepath.Join(cur, part)
		if !privateEntry(cur, sid.String()) {
			return false
		}
	}
	return true
}

func privateEntry(path, account string) bool {
	p, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return false
	}
	h, err := windows.CreateFile(p, windows.READ_CONTROL|windows.FILE_READ_ATTRIBUTES,
		windows.FILE_SHARE_READ|windows.FILE_SHARE_WRITE|windows.FILE_SHARE_DELETE, nil,
		windows.OPEN_EXISTING, windows.FILE_FLAG_OPEN_REPARSE_POINT|windows.FILE_FLAG_BACKUP_SEMANTICS, 0)
	if err != nil {
		return false
	}
	defer windows.CloseHandle(h)
	var st windows.ByHandleFileInformation
	if windows.GetFileInformationByHandle(h, &st) != nil || st.FileAttributes&windows.FILE_ATTRIBUTE_REPARSE_POINT != 0 ||
		(st.FileAttributes&windows.FILE_ATTRIBUTE_DIRECTORY == 0 && st.NumberOfLinks != 1) {
		return false
	}
	sd, err := windows.GetSecurityInfo(h, windows.SE_FILE_OBJECT, windows.DACL_SECURITY_INFORMATION|windows.OWNER_SECURITY_INFORMATION)
	if err != nil {
		return false
	}
	allowed := map[string]bool{account: true, "S-1-5-18": true, "S-1-5-32-544": true}
	owner, _, err := sd.Owner()
	if err != nil || owner == nil || !allowed[owner.String()] {
		return false
	}
	acl, _, err := sd.DACL()
	if err != nil || acl == nil {
		return false
	}
	found := false
	for n := uint32(0); n < uint32(acl.AceCount); n++ {
		var ace *windows.ACCESS_ALLOWED_ACE
		if windows.GetAce(acl, n, &ace) != nil || ace == nil || ace.Header.AceType != windows.ACCESS_ALLOWED_ACE_TYPE {
			return false
		}
		id := (*windows.SID)(unsafe.Pointer(&ace.SidStart))
		if !id.IsValid() || !allowed[id.String()] {
			return false
		}
		if id.String() == account {
			found = true
		}
	}
	return found
}

type report struct {
	Name, PathName, StartName, State, StartMode  string
	ProcessId, ExitCode, ServiceSpecificExitCode uint32
	Worker                                       bool
}

func child(pid uint32, expected string) bool {
	if pid == 0 {
		return false
	}
	snapshot, err := windows.CreateToolhelp32Snapshot(windows.TH32CS_SNAPPROCESS, 0)
	if err != nil {
		return false
	}
	defer windows.CloseHandle(snapshot)
	var e windows.ProcessEntry32
	e.Size = uint32(unsafe.Sizeof(e))
	for err = windows.Process32First(snapshot, &e); err == nil; err = windows.Process32Next(snapshot, &e) {
		if e.ParentProcessID != pid || !strings.EqualFold(windows.UTF16ToString(e.ExeFile[:]), filepath.Base(expected)) {
			continue
		}
		h, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, e.ProcessID)
		if err != nil {
			return false
		}
		var buf [1024]uint16
		size := uint32(len(buf))
		err = windows.QueryFullProcessImageName(h, 0, &buf[0], &size)
		windows.CloseHandle(h)
		if err == nil && strings.EqualFold(windows.UTF16ToString(buf[:]), expected) {
			return true
		}
	}
	return false
}
func query(s service) error {
	cmd := command(s, "")
	if cmd == nil {
		return os.ErrInvalid
	}
	m, err := mgr.Connect()
	if err != nil {
		return err
	}
	defer m.Disconnect()
	out := json.NewEncoder(os.Stdout)
	h, err := m.OpenService(s.name)
	if errors.Is(err, windows.ERROR_SERVICE_DOES_NOT_EXIST) {
		return out.Encode(nil)
	}
	if err != nil {
		return err
	}
	defer h.Close()
	cfg, err := h.Config()
	if err != nil {
		return err
	}
	st, err := h.Query()
	if err != nil {
		return err
	}
	state := map[svc.State]string{svc.Stopped: "Stopped", svc.StartPending: "StartPending", svc.Running: "Running", svc.StopPending: "StopPending"}
	mode := map[uint32]string{windows.SERVICE_DISABLED: "Disabled", windows.SERVICE_AUTO_START: "Auto", windows.SERVICE_DEMAND_START: "Manual"}
	return out.Encode(report{s.name, cfg.BinaryPathName, cfg.ServiceStartName, state[st.State], mode[cfg.StartType], st.ProcessId, st.Win32ExitCode, st.ServiceSpecificExitCode, child(st.ProcessId, cmd.Path)})
}
