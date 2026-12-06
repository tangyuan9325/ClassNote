package server

import (
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"classnote/internal/config"
)

// 背景文件放在 data/background 下；单文件上限 80MB（一段 20 秒的 1080p 视频大概这个量级）。
const (
	bgDir        = "background"
	bgMaxBytes   = 80 << 20
	bgUploadForm = "file"
)

var bgImageExt = map[string]string{
	".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
	".webp": "image/webp", ".gif": "image/gif", ".avif": "image/avif",
}

var bgVideoExt = map[string]string{
	".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime", ".m4v": "video/x-m4v",
}

func (s *Server) bgDirPath() string {
	return filepath.Join(s.paths.Root, "data", bgDir)
}

// handleBackgroundUpload 接收 settings 里选中的图片/视频。
//
// 先落临时文件再改名：中途失败不会把上一张能用的背景弄坏；换新文件时删旧的，
// 避免用户反复试图把 data 目录堆到几个 G。
func (s *Server) handleBackgroundUpload(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, fmt.Errorf("只支持 POST"))
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, bgMaxBytes+1<<20)
	if err := r.ParseMultipartForm(8 << 20); err != nil {
		writeErr(w, http.StatusBadRequest, fmt.Errorf("读取上传内容失败：%w", err))
		return
	}
	f, head, err := r.FormFile(bgUploadForm)
	if err != nil {
		writeErr(w, http.StatusBadRequest, fmt.Errorf("没有收到文件"))
		return
	}
	defer f.Close()
	if head.Size > bgMaxBytes {
		writeErr(w, http.StatusRequestEntityTooLarge, fmt.Errorf("文件超过 80MB，换小一点的背景吧"))
		return
	}

	ext := strings.ToLower(filepath.Ext(head.Filename))
	_, isImg := bgImageExt[ext]
	_, isVid := bgVideoExt[ext]
	if !isImg && !isVid {
		writeErr(w, http.StatusBadRequest, fmt.Errorf("只支持 jpg/png/webp/gif/avif 与 mp4/webm/mov"))
		return
	}

	dir := s.bgDirPath()
	if err := os.MkdirAll(dir, 0o755); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	tmp, err := os.CreateTemp(dir, "upload-*"+ext)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	tmpName := tmp.Name()
	defer os.Remove(tmpName) // 成功改名后这里就是空操作
	n, err := io.Copy(tmp, io.LimitReader(f, bgMaxBytes+1))
	tmp.Close()
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	if n > bgMaxBytes {
		writeErr(w, http.StatusRequestEntityTooLarge, fmt.Errorf("文件超过 80MB，换小一点的背景吧"))
		return
	}

	// 嗅探真实类型：扩展名是用户随便改的，不能只信后缀。
	sniff, err := sniffFile(tmpName)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	kind := "image"
	if isVid {
		kind = "video"
	}
	if isImg && !strings.HasPrefix(sniff, "image/") {
		writeErr(w, http.StatusBadRequest, fmt.Errorf("这个文件看起来不是图片"))
		return
	}
	if isVid && !strings.HasPrefix(sniff, "video/") {
		// 部分 mp4 的 ftyp 在偏移 4 字节，http.DetectContentType 会认成 octet-stream；
		// 只要后缀对、体积对就放行，浏览器解码失败时前端会提示。
		if sniff != "application/octet-stream" {
			writeErr(w, http.StatusBadRequest, fmt.Errorf("这个文件看起来不是视频"))
			return
		}
	}

	name := fmt.Sprintf("bg-%d%s", time.Now().UnixNano(), ext)
	dst := filepath.Join(dir, name)
	if err := os.Rename(tmpName, dst); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}

	old := s.cfg.Get().UI.Background.File
	_, err = s.cfg.Update(func(c *config.Config) error {
		c.UI.Background.Kind = kind
		c.UI.Background.File = name
		if c.UI.Background.Opacity == 0 {
			c.UI.Background.Opacity = 100
		}
		if c.UI.Background.Fit == "" {
			c.UI.Background.Fit = "cover"
		}
		return nil
	})
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	if old != "" && old != name {
		_ = os.Remove(filepath.Join(dir, old))
	}
	writeJSON(w, map[string]any{"ok": true, "config": s.cfg.Redacted(), "kind": kind, "file": name})
}

// handleBackgroundClear 清掉自定义背景，回到内置纯色。
func (s *Server) handleBackgroundClear(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodDelete && r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, fmt.Errorf("只支持 DELETE"))
		return
	}
	old := s.cfg.Get().UI.Background.File
	_, err := s.cfg.Update(func(c *config.Config) error {
		c.UI.Background.Kind = "none"
		c.UI.Background.File = ""
		return nil
	})
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	if old != "" {
		_ = os.Remove(filepath.Join(s.bgDirPath(), old))
	}
	writeJSON(w, map[string]any{"ok": true, "config": s.cfg.Redacted()})
}

// handleBackgroundFile 输出当前背景文件。
//
// 用文件名做 ETag：换背景必然换名，所以缓存可以放一年，切回旧图也不会串味。
func (s *Server) handleBackgroundFile(w http.ResponseWriter, r *http.Request) {
	b := s.cfg.Get().UI.Background
	if b.Kind == "none" || b.File == "" {
		http.NotFound(w, r)
		return
	}
	p := filepath.Join(s.bgDirPath(), filepath.Base(b.File))
	f, err := os.Open(p)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil {
		http.NotFound(w, r)
		return
	}
	etag := fmt.Sprintf(`"%s"`, b.File)
	w.Header().Set("ETag", etag)
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	if r.Header.Get("If-None-Match") == etag {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	http.ServeContent(w, r, b.File, st.ModTime(), f)
}

// handleConfigReveal 在系统文件管理器里定位 config.json（设置里的「打开配置文件」）。
func (s *Server) handleConfigReveal(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, fmt.Errorf("只支持 POST"))
		return
	}
	p := s.paths.Config
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("explorer", "/select,"+p)
	case "darwin":
		cmd = exec.Command("open", "-R", p)
	default:
		cmd = exec.Command("xdg-open", filepath.Dir(p))
	}
	// explorer 选中文件后返回码是 1，不能当成失败。
	_ = cmd.Start()
	writeJSON(w, map[string]any{"ok": true, "path": p})
}

func sniffFile(p string) (string, error) {
	f, err := os.Open(p)
	if err != nil {
		return "", err
	}
	defer f.Close()
	buf := make([]byte, 512)
	n, _ := io.ReadFull(f, buf)
	return http.DetectContentType(buf[:n]), nil
}
