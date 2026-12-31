//go:build windows

package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	_ "embed"
	"fmt"
	"golang.org/x/sys/windows"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

//go:embed payload.zip
var payload []byte

func extract(root string) error {
	r, err := zip.NewReader(bytes.NewReader(payload), int64(len(payload)))
	if err != nil {
		return err
	}
	d, err := os.Lstat(root)
	fresh := os.IsNotExist(err)
	if !fresh && (err != nil || !d.IsDir() || d.Mode()&os.ModeSymlink != 0) {
		return fmt.Errorf("invalid target")
	}
	base := root
	if fresh {
		base, err = os.MkdirTemp(filepath.Dir(root), "OSP-staging-")
		if err != nil {
			return err
		}
		defer os.RemoveAll(base)
	}
	for _, f := range r.File {
		if !filepath.IsLocal(f.Name) || !f.Mode().IsRegular() || strings.Contains(f.Name, ":") {
			return fmt.Errorf("unexpected package path")
		}
		file := filepath.Join(base, f.Name)
		rd, err := f.Open()
		if err != nil {
			return err
		}
		if fresh {
			if err = os.MkdirAll(filepath.Dir(file), 0755); err != nil {
				return err
			}
			out, err := os.OpenFile(file, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0644)
			if err != nil {
				return err
			}
			_, err = io.Copy(out, rd)
			if err != nil {
				out.Close()
				return err
			}
			if err = out.Close(); err != nil {
				return err
			}
		} else {
			actual, err := filepath.EvalSymlinks(file)
			if err != nil || !strings.EqualFold(actual, file) {
				return fmt.Errorf("unexpected existing path")
			}
			stored, err := os.Open(file)
			if err != nil {
				return err
			}
			a, b := sha256.New(), sha256.New()
			_, x := io.Copy(a, stored)
			stored.Close()
			_, y := io.Copy(b, rd)
			if x != nil || y != nil || !bytes.Equal(a.Sum(nil), b.Sum(nil)) {
				return fmt.Errorf("existing files differ, no replacement")
			}
		}
		if err = rd.Close(); err != nil {
			return err
		}
	}
	if fresh {
		if err = os.Mkdir(filepath.Join(base, "state"), 0755); err != nil {
			return err
		}
		if err = os.Mkdir(filepath.Join(base, "cfg"), 0755); err != nil {
			return err
		}
		return os.Rename(base, root)
	}
	return nil
}
func run() error {
	if !windows.GetCurrentProcessToken().IsElevated() {
		if len(os.Args) == 1 {
			path, err := os.Executable()
			if err != nil {
				return err
			}
			file, err := windows.UTF16PtrFromString(path)
			if err != nil {
				return err
			}
			verb, _ := windows.UTF16PtrFromString("runas")
			return windows.ShellExecute(0, verb, file, nil, nil, windows.SW_SHOWNORMAL)
		}
		return fmt.Errorf("Unsigned pilot. Verify your download, then right-click and Run as administrator on Windows 11 x64.")
	}
	if len(os.Args) == 1 {
		fmt.Println("Token Depot is checking your node and drives. Please wait...")
	}
	dir, err := windows.KnownFolderPath(windows.FOLDERID_ProgramFiles, 0)
	if err != nil {
		return err
	}
	root := filepath.Join(dir, "Token Depot Indexer 0.4.0-rc4")
	if err = extract(root); err != nil {
		return err
	}
	mode := "gui"
	if len(os.Args) > 1 {
		mode = os.Args[1]
		if mode != "status" && mode != "verify" && mode != "volumes" && mode != "apply" && mode != "inspect" && mode != "quick" {
			return fmt.Errorf("unknown option")
		}
	}
	args := []string{filepath.Join(root, "setup.cjs")}
	args = append(args, mode)
	if mode == "apply" || mode == "quick" {
		if len(os.Args) != 4 || os.Args[3] != "--confirm" {
			return fmt.Errorf("confirmation required")
		}
		args = append(args, os.Args[2], os.Args[3])
	}
	cmd := exec.Command(filepath.Join(root, "node.exe"), args...)
	sys, err := windows.GetSystemDirectory()
	if err != nil {
		return err
	}
	cmd.Dir = root
	cmd.Env = []string{"SystemRoot=" + filepath.Dir(sys), "WINDIR=" + filepath.Dir(sys), "PATH=" + sys, "COMSPEC=" + filepath.Join(sys, "cmd.exe")}
	for _, key := range []string{"TEMP", "TMP", "ProgramFiles", "ProgramData", "USERPROFILE", "LOCALAPPDATA", "APPDATA", "PROCESSOR_ARCHITECTURE", "NUMBER_OF_PROCESSORS"} {
		cmd.Env = append(cmd.Env, key+"="+os.Getenv(key))
	}
	cmd.Stdin = os.Stdin
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	return cmd.Run()
}
func main() {
	err := run()
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
	}
	if err != nil {
		os.Exit(1)
	}
}
