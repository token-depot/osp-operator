//go:build windows

package main

import (
	"os"
	"path/filepath"
	"regexp"

	"golang.org/x/sys/windows"
)

// Windows refuses fsync on a directory handle. Flush the file before this
// same-volume move and request write-through for each publication transition.
func publishMove(from, to string) bool {
	exe, err := os.Executable()
	net := filepath.Base(filepath.Dir(from))
	if err != nil || (net != "mainnet" && net != "testnet-10") {
		return false
	}
	s := service{"osp-indexer-" + net, filepath.Dir(exe)}
	root, err := storage(s)
	dir := filepath.Join(root, net, "exports", net)
	if err != nil || filepath.Dir(from) != dir || filepath.Dir(to) != dir ||
		from != filepath.Clean(from) || to != filepath.Clean(to) || !private(s, from) {
		return false
	}
	a, b := filepath.Base(from), filepath.Base(to)
	match := func(pattern, v string) bool { return regexp.MustCompile(pattern).MatchString(v) }
	const gen = "^[1-9][0-9]*$"
	flags := uint32(windows.MOVEFILE_WRITE_THROUGH)
	switch {
	case b == "latest.json" && match("^[.]latest-[0-9a-f-]{36}$", a):
		if _, e := os.Lstat(to); !os.IsNotExist(e) && !private(s, to) {
			return false
		}
		flags |= windows.MOVEFILE_REPLACE_EXISTING
	case match("^[.]stage-[A-Za-z0-9]{6}$", a) && match(gen, b):
	case match(gen, a) && match("^[.]retired-[0-9a-f-]{36}$", b):
	default:
		return false
	}
	src, se := windows.UTF16PtrFromString(from)
	dst, de := windows.UTF16PtrFromString(to)
	return se == nil && de == nil && windows.MoveFileEx(src, dst, flags) == nil
}
