//go:build windows

package main

import (
	"encoding/json"
	"fmt"
	"golang.org/x/sys/windows"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"unsafe"
)

// Only the elevated installer may create an empty state directory. A service
// restart must find the same local NTFS volume and the same directory object.
type location struct {
	Drive  string `json:"drive"`
	Volume string `json:"volume"`
	Tag    string `json:"tag"`
	Inode  string `json:"inode"`
}

func inspect(s service, loc location, create bool) (string, error) {
	bad := fmt.Errorf("storage identity mismatch")
	if command(s, "") == nil || !regexp.MustCompile("^[A-Z]:$").MatchString(loc.Drive) || !regexp.MustCompile("^[0-9a-f]{24}$").MatchString(loc.Tag) {
		return "", bad
	}
	mount, _ := windows.UTF16PtrFromString(loc.Drive + "\\")
	var guid, fs [128]uint16
	if windows.GetDriveType(mount) != windows.DRIVE_FIXED || windows.GetVolumeNameForVolumeMountPoint(mount, &guid[0], 128) != nil || !strings.EqualFold(loc.Volume, windows.UTF16ToString(guid[:])) || windows.GetVolumeInformation(mount, nil, 0, nil, nil, nil, &fs[0], 128) != nil || windows.UTF16ToString(fs[:]) != "NTFS" {
		return "", bad
	}
	p := filepath.Join(loc.Drive+"\\", "TokenDepot-"+s.name+"-"+loc.Tag)
	ptr, _ := windows.UTF16PtrFromString(p)
	sid, _, _, err := windows.LookupSID("", "NT SERVICE\\"+s.name)
	if err != nil {
		return "", err
	}
	sd, err := windows.SecurityDescriptorFromString("D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;0x1301bf;;;" + sid.String() + ")")
	if err != nil {
		return "", err
	}
	if create {
		if !windows.GetCurrentProcessToken().IsElevated() || loc.Inode != "" {
			return "", bad
		}
		var sa windows.SecurityAttributes
		sa.Length = uint32(unsafe.Sizeof(sa))
		sa.SecurityDescriptor = sd
		if err = windows.CreateDirectory(ptr, &sa); err != nil {
			return "", err
		}
	}
	h, err := windows.CreateFile(ptr, windows.FILE_READ_ATTRIBUTES|windows.READ_CONTROL, windows.FILE_SHARE_READ|windows.FILE_SHARE_WRITE, nil, windows.OPEN_EXISTING, windows.FILE_FLAG_BACKUP_SEMANTICS|windows.FILE_FLAG_OPEN_REPARSE_POINT, 0)
	if err != nil {
		return "", err
	}
	defer windows.CloseHandle(h)
	var stat windows.ByHandleFileInformation
	if windows.GetFileInformationByHandle(h, &stat) != nil || stat.FileAttributes&windows.FILE_ATTRIBUTE_REPARSE_POINT != 0 || stat.FileAttributes&windows.FILE_ATTRIBUTE_DIRECTORY == 0 {
		return "", bad
	}
	if !create && fmt.Sprint(uint64(stat.FileIndexHigh)<<32|uint64(stat.FileIndexLow)) != loc.Inode {
		return "", bad
	}
	existing, err := windows.GetSecurityInfo(h, windows.SE_FILE_OBJECT, windows.DACL_SECURITY_INFORMATION)
	if err != nil || sd.String() == "" || existing.String() != sd.String() {
		return "", bad
	}
	return p, nil
}
func storage(s service) (string, error) {
	data, err := os.ReadFile(filepath.Join(s.root, "cfg", s.name+".volume.json"))
	if err != nil {
		return "", err
	}
	var loc location
	if err = json.Unmarshal(data, &loc); err != nil {
		return "", err
	}
	return inspect(s, loc, false)
}
