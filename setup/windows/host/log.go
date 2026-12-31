package main

import "os"

// exec.Cmd serializes stdout/stderr to the same writer. Limit the active
// file during long runs, without ever following a log rotation destination.
const logLimit = 4 << 20

type limitedLog struct{ file *os.File }

func (l *limitedLog) Write(buf []byte) (int, error) {
	n := len(buf)
	if n > logLimit {
		buf = buf[n-logLimit:]
	}
	st, e := l.file.Stat()
	if e != nil {
		return 0, e
	}
	if st.Size()+int64(len(buf)) > logLimit {
		if e = l.file.Truncate(0); e != nil {
			return 0, e
		}
	}
	_, e = l.file.Write(buf)
	if e != nil {
		return 0, e
	}
	return n, nil
}
