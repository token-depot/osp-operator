package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestLimitedLog(t *testing.T) {
	f, e := os.OpenFile(filepath.Join(t.TempDir(), "service.log"), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0600)
	if e != nil {
		t.Fatal(e)
	}
	defer f.Close()
	l := limitedLog{f}
	for _, size := range []int{logLimit - 8, 64, logLimit + 9, 100, logLimit, 1} {
		n, err := l.Write(make([]byte, size))
		st, statErr := f.Stat()
		if err != nil || n != size || statErr != nil || st.Size() > logLimit || st.Size() <= 0 {
			t.Fatalf("write %d: n=%d error=%v stat=%v", size, n, err, statErr)
		}
	}
}
