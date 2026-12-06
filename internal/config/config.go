// Package config 负责应用配置的定义、默认值、加载与持久化。
package config

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// Config 是应用的全部可持久化配置。
type Config struct {
	Version   int                `json:"version"`
	Onboarded bool               `json:"onboarded"`
	Provider  ProviderConfig     `json:"provider"`
	WebAI     WebAIConfig        `json:"webAI"`
	ASR       ASRConfig          `json:"asr"`
	OCR       OCRConfig          `json:"ocr"`
	Capture   CaptureConfig      `json:"capture"`
	Lesson    LessonConfig       `json:"lesson"`
	Integ     IntegrationsConfig `json:"integrations"`
	UI        UIConfig           `json:"ui"`
	Server    ServerConfig       `json:"server"`
	Notify    NotifyConfig       `json:"notify"`
	GitHub    GitHubConfig       `json:"github"`
	Agent     AgentConfig        `json:"agent"`
	LastRun   time.Time          `json:"lastRun"`
}

// GitHubConfig 控制更新检查与仓库信息。
type GitHubConfig struct {
	// Repo 形如 "tangyuan9325/ClassNote"
	Repo         string `json:"repo"`
	Token        string `json:"token,omitempty"`
	CheckUpdates bool   `json:"checkUpdates"`

	// Mirror 是加速节点的选择：auto（默认，运行时测速）/ off（只用直连）/ 节点 ID
	Mirror string `json:"mirror,omitempty"`
	// Mirrors 是用户自定义的加速前缀，最多 5 条，和内置节点一起测速
	Mirrors []string `json:"mirrors,omitempty"`
	// SpeedTestOff 关掉自动测速。用反向开关是为了让旧配置（没有这个字段，
	// 零值 false）默认就是「测速开着」——不然升级上来的用户会静默失去加速。
	SpeedTestOff bool `json:"speedTestOff,omitempty"`
	// LastNode 是上次测速选中的节点，下次优先复用，省掉十秒等待
	LastNode string `json:"lastNode,omitempty"`
}

// normalizeGitHub 清理更新相关的用户输入。
//
// 这些字段会直接拼进下载地址，必须在这里挡住奇怪的值：
// 一个带空格或斜杠的「节点 ID」会让测速永远匹配不上，而一个
// 非 https 的自定义前缀等于把更新包交给明文链路。
func normalizeGitHub(g *GitHubConfig) {
	g.Mirror = strings.TrimSpace(g.Mirror)
	if g.Mirror != "" && g.Mirror != "auto" && g.Mirror != "off" {
		if len(g.Mirror) > 32 || strings.ContainsAny(g.Mirror, " \t\r\n/\\") {
			g.Mirror = "" // 形状不对就回落自动，别让一个坏值卡死下载
		}
	}
	g.LastNode = strings.TrimSpace(g.LastNode)
	if len(g.LastNode) > 32 || strings.ContainsAny(g.LastNode, " \t\r\n/\\") {
		g.LastNode = ""
	}

	out := make([]string, 0, len(g.Mirrors))
	seen := map[string]bool{}
	for _, raw := range g.Mirrors {
		p := strings.TrimSpace(raw)
		if p == "" || !strings.HasPrefix(p, "https://") {
			continue // 只放行 https
		}
		if !strings.HasSuffix(p, "/") {
			p += "/"
		}
		if seen[p] {
			continue
		}
		seen[p] = true
		out = append(out, p)
		if len(out) == 5 {
			break
		}
	}
	g.Mirrors = out
}

// NotifyConfig 控制机器人通知。
type NotifyConfig struct {
	Enabled   bool             `json:"enabled"`
	Providers []NotifyProvider `json:"providers"`
}

// NotifyProvider 一个通知渠道。
type NotifyProvider struct {
	Name    string   `json:"name"`
	Type    string   `json:"type"` // wecom | dingtalk | feishu | telegram | serverchan | webhook
	Enabled bool     `json:"enabled"`
	Webhook string   `json:"webhook,omitempty"`
	Secret  string   `json:"secret,omitempty"`
	Token   string   `json:"token,omitempty"`
	ChatID  string   `json:"chatId,omitempty"`
	Events  []string `json:"events,omitempty"` // info / warn / error / *，空表示全部
}

// ServerConfig 控制局域网访问与访问密钥。
type ServerConfig struct {
	// Access: local 只监听本机（默认）；lan 监听局域网（需要密钥）
	Access string `json:"access"`
	// Token 访问密钥，首次启动随机生成，用户修改后持久保存
	Token string `json:"token"`
}

// ProviderConfig 描述大模型 API 接入方式。
type ProviderConfig struct {
	Mode        string            `json:"mode"`     // api | web
	Preset      string            `json:"preset"`   // deepseek / qwen / kimi / zhipu / openai / siliconflow / ollama / custom
	BaseURL     string            `json:"baseURL"`  // OpenAI 兼容或 Anthropic 的 base url
	APIKey      string            `json:"apiKey"`   //
	Model       string            `json:"model"`    //
	Protocol    string            `json:"protocol"` // openai | anthropic
	Temperature float64           `json:"temperature"`
	MaxTokens   int               `json:"maxTokens"`
	Vision      bool              `json:"vision"` // 模型是否支持图片输入
	TimeoutSec  int               `json:"timeoutSec"`
	Headers     map[string]string `json:"headers,omitempty"`
}

// WebAIConfig 描述网页版 AI 的浏览器自动化参数。
type WebAIConfig struct {
	Site         string            `json:"site"`        // qwen | deepseek | custom
	URL          string            `json:"url"`         //
	BrowserPath  string            `json:"browserPath"` // 空则自动探测 Edge/Chrome
	ProfileDir   string            `json:"profileDir"`  // 便于保留登录态
	Headless     bool              `json:"headless"`
	LoggedIn     bool              `json:"loggedIn"`
	Selectors    map[string]string `json:"selectors,omitempty"`
	ReplyTimeout int               `json:"replyTimeoutSec"`
	// ChatsFile 是「每门课一条固定对话」的记录文件，由程序在启动时填成
	// <数据目录>/webai-chats.json，不写进配置文件。
	ChatsFile string `json:"-"`
	// ChatMode 决定网页版怎么用对话：
	//   per-subject（默认）每门课固定一条对话，系统提示只写一次；
	//   per-page 每页新开对话（旧行为，页面之间不串上下文）。
	ChatMode string `json:"chatMode,omitempty"`
	// NoPrimeOnStart 取反语义：零值即「启动时自动准备对话」。
	// 用 PrimeOnStart 的话，老配置文件里没有这个字段，升级后会被当成关闭，
	// 正好和「配好就能用」的预期相反。
	NoPrimeOnStart bool `json:"noPrimeOnStart,omitempty"`
}

// ASRConfig 描述语音转写参数。
type ASRConfig struct {
	Mode       string  `json:"mode"` // api | local | off
	BaseURL    string  `json:"baseURL"`
	APIKey     string  `json:"apiKey"`
	Model      string  `json:"model"`
	Language   string  `json:"language"`
	LocalExe   string  `json:"localExe"`
	LocalModel string  `json:"localModel"`
	LocalPort  int     `json:"localPort"`  // 本地 whisper-server 端口（0 = 默认 18095）
	Mirror     string  `json:"mirror"`     // 模型下载源（空 = 自动：国内镜像优先）
	AutoModel  bool    `json:"autoModel"`  // 首次运行自动下载轻量模型
	ChunkSec   int     `json:"chunkSec"`   // 单段最长秒数
	SilenceMS  int     `json:"silenceMs"`  // 静音判定时长
	Threshold  float64 `json:"threshold"`  // 0-1 能量阈值
	Device     int     `json:"device"`     // -1 默认设备
	SampleRate int     `json:"sampleRate"` //
}

// OCRConfig 描述画面文字识别服务。
//
// 默认对接 baidu/Unlimited-OCR（3B 文档解析模型，本地 GPU 跑，OpenAI 兼容接口）。
// 关掉时一切照旧：PPT 走 PPTX 里的文字，识别只由视觉模型负责。
type OCRConfig struct {
	Enabled    bool   `json:"enabled"`
	BaseURL    string `json:"baseUrl"`
	APIKey     string `json:"apiKey"`
	Model      string `json:"model"`
	Prompt     string `json:"prompt"`
	Mode       string `json:"mode"`       // fallback：PPTX 没文字时才用 | always：每页都用，补手写与图片里的字
	TimeoutSec int    `json:"timeoutSec"` // 单页识别超时
	MaxChars   int    `json:"maxChars"`   // 送入分析的最长字符数
	// ForceCPU 让识别按 CPU 推理来跑：请求会带上 X-ClassNote-Device: cpu，
	// 送进去的图缩到 1152 宽（CPU 上视觉 token 的数量直接决定耗时），
	// 超时也放宽到 180 秒。没有独显的机器打开它，识别慢一点但不会把显存打爆。
	ForceCPU bool `json:"forceCpu,omitempty"`
}

// CaptureConfig 描述截图行为。
type CaptureConfig struct {
	Mode           string `json:"mode"` // auto | window | fullscreen
	IntervalMS     int    `json:"intervalMs"`
	AutoOnSlide    bool   `json:"autoOnSlide"`
	Hotkey         string `json:"hotkey"`
	CropBlackBars  bool   `json:"cropBlackBars"`
	ExportHighRes  bool   `json:"exportHighRes"`
	KeepSourceFile bool   `json:"keepSourceFile"`
	MaxWidth       int    `json:"maxWidth"`
	JPEGQuality    int    `json:"jpegQuality"`
	DiffThreshold  int    `json:"diffThreshold"` // 0-64，越大越迟钝
}

// LessonConfig 描述课堂监听策略。
type LessonConfig struct {
	Subjects        []string         `json:"subjects"` // 启用监听的学科
	AutoStart       bool             `json:"autoStart"`
	AutoStop        bool             `json:"autoStop"`
	AutoReport      bool             `json:"autoReport"`
	AnalyzeSlides   bool             `json:"analyzeSlides"`
	NotesLanguage   string           `json:"notesLanguage"`
	ManualTimetable []TimetableEntry `json:"manualTimetable,omitempty"`
}

// TimetableEntry 是手动课表中的一节课。
type TimetableEntry struct {
	Weekday int    `json:"weekday"` // 0=周日 ... 6=周六
	Start   string `json:"start"`   // HH:MM
	End     string `json:"end"`     //
	Subject string `json:"subject"` //
	Room    string `json:"room"`    //
}

// IntegrationsConfig 汇总外部软件联动配置。
type IntegrationsConfig struct {
	ClassIsland ClassIslandConfig `json:"classIsland"`
	ICC         ICCConfig         `json:"icc"`
}

// ClassIslandConfig 描述课表软件联动。
type ClassIslandConfig struct {
	Enabled bool   `json:"enabled"`
	DataDir string `json:"dataDir"`
	ExePath string `json:"exePath"`
	PollMS  int    `json:"pollMs"`
}

// ICCConfig 描述 InkCanvasForClass CE 联动。
type ICCConfig struct {
	Enabled    bool   `json:"enabled"`
	ExePath    string `json:"exePath"`
	PluginDir  string `json:"pluginDir"`
	AutoInject bool   `json:"autoInject"`
	PluginSrc  string `json:"pluginSrc"`
}

// UIConfig 描述界面偏好。
type CustomTheme struct {
	ID   string            `json:"id"`
	Name string            `json:"name"`
	Note string            `json:"note,omitempty"`
	Vars map[string]string `json:"vars"`
}

// BackgroundConfig 是自定义背景：在内置纯色之外，允许用一张图片或一段视频。
//
// 只存文件名不存绝对路径，程序目录整体搬走后还能找得到；文件本身放在
// data/background/ 下，由 /api/ui/background/file 提供。
type BackgroundConfig struct {
	Kind    string `json:"kind"`           // none | image | video
	File    string `json:"file,omitempty"` // data/background 下的文件名
	Opacity int    `json:"opacity"`        // 0-100，媒体自身不透明度
	Dim     int    `json:"dim"`            // 0-100，压暗遮罩，保证前景字看得清
	Blur    int    `json:"blur"`           // 0-40 px，背景虚化
	Fit     string `json:"fit"`            // cover | contain
}

type UIConfig struct {
	Theme            string        `json:"theme"` // claude | graphite | mist | forest 或自定义 ID
	Accent           string        `json:"accent"`
	Density          string        `json:"density"` // comfortable | compact
	SidebarCollapsed bool          `json:"sidebarCollapsed"`
	FontScale        int           `json:"fontScale"`
	CustomThemes     []CustomTheme `json:"customThemes,omitempty"`
	ShowFloatBall    bool          `json:"showFloatBall"`
	// Style 是界面骨架：legacy（ClassNote 原有布局）| dsh（借鉴 DeepSeek Harness 的布局）
	Style string `json:"style"`
	// HideStyleNotice 隐藏 DSH 布局里的来源标注。
	// 取反命名是刻意的：借鉴别人的设计要写清来源，零值必须是「显示」，
	// 老配置文件里没有这个字段时才不会默默把标注关掉。
	HideStyleNotice bool `json:"hideStyleNotice,omitempty"`
	// Background 是用户换上的图片/视频背景；Kind=none 时用内置纯色。
	Background BackgroundConfig `json:"background"`
}

// AgentConfig 控制本地 Agent 与插件。
type AgentConfig struct {
	// Permission: all 全部访问 | remind 敏感操作提醒 | review 全部人工审查
	Permission string `json:"permission"`
	// Model 课堂助手使用的模型（空 = 跟随 provider；web:qwen / web:deepseek = 网页版）
	Model string `json:"model"`
	// MaxSteps 一次 Agent 运行最多几步（工具往返），0 表示用默认 6。
	MaxSteps int `json:"maxSteps"`
	// SkillsDir 插件目录（空 = 数据目录下的 plugins/skills）
	SkillsDir string `json:"skillsDir"`
}

// Store 提供线程安全的配置访问与落盘。
type Store struct {
	mu   sync.RWMutex
	path string
	cfg  Config
}

// Default 返回默认配置。
func Default() Config {
	return Config{
		Version: 1,
		Server: ServerConfig{
			Access: "local",
			Token:  "",
		},
		Provider: ProviderConfig{
			Mode:        "api",
			Preset:      "deepseek",
			BaseURL:     "https://api.deepseek.com/v1",
			Model:       "deepseek-chat",
			Protocol:    "openai",
			Temperature: 0.3,
			MaxTokens:   4096,
			Vision:      false,
			TimeoutSec:  120,
		},
		WebAI: WebAIConfig{
			Site:         "qwen",
			URL:          "https://chat.qwen.ai/",
			Headless:     false,
			ReplyTimeout: 180,
			Selectors:    map[string]string{},
			ChatMode:     "per-subject",
		},
		ASR: ASRConfig{
			Mode:       "local",
			BaseURL:    "https://api.siliconflow.cn/v1",
			Model:      "FunAudioLLM/SenseVoiceSmall",
			Language:   "zh",
			ChunkSec:   10,
			SilenceMS:  700,
			Threshold:  0.012,
			Device:     -1,
			SampleRate: 16000,
		},
		// 默认开启，但只做「兜底识别」：PPT 课件仍优先读 PPTX 里的文字，
		// 只有白板、手写、扫描件这类拿不到文本的画面才会走 OCR。
		// 服务没起时由引擎快速熔断，不会拖慢正常的翻页分析。
		OCR: OCRConfig{
			Enabled:    true,
			BaseURL:    "http://127.0.0.1:10000/v1",
			Model:      "Unlimited-OCR",
			Prompt:     "document parsing.",
			Mode:       "fallback",
			TimeoutSec: 90,
			MaxChars:   6000,
		},
		Capture: CaptureConfig{
			Mode:          "auto",
			IntervalMS:    700,
			AutoOnSlide:   true,
			Hotkey:        "Ctrl+Alt+S",
			CropBlackBars: true,
			ExportHighRes: true,
			MaxWidth:      1600,
			JPEGQuality:   88,
			DiffThreshold: 6,
		},
		Lesson: LessonConfig{
			Subjects:      []string{"语文"},
			AutoStart:     true,
			AutoStop:      true,
			AutoReport:    true,
			AnalyzeSlides: true,
			NotesLanguage: "zh",
		},
		Integ: IntegrationsConfig{
			ClassIsland: ClassIslandConfig{Enabled: true, PollMS: 5000},
			ICC:         ICCConfig{Enabled: true, AutoInject: true},
		},
		UI: UIConfig{
			Theme:         "claude",
			ShowFloatBall: true, // 默认显示；用户在外观里关掉后，normalize 不再强制打开
			Accent:        "#C96442",
			Density:       "comfortable",
			FontScale:     100,
			Style:         "legacy",
			Background:    BackgroundConfig{Kind: "none", Opacity: 100, Dim: 35, Blur: 0, Fit: "cover"},
		},
	}
}

// Load 读取配置；文件不存在时写入默认值。
// NewToken 生成访问密钥：cn_ + 24 位十六进制随机串。
func NewToken() string {
	var b [12]byte
	if _, err := rand.Read(b[:]); err != nil {
		// 极端情况下的退化随机
		return fmt.Sprintf("cn_%012x", time.Now().UnixNano())
	}
	return "cn_" + hex.EncodeToString(b[:])
}

func Load(path string) (*Store, error) {
	s := &Store{path: path, cfg: Default()}
	raw, err := os.ReadFile(path)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			if e := s.saveLocked(); e != nil {
				return s, e
			}
			return s, nil
		}
		return s, err
	}
	// 以默认值为底，避免旧版本配置缺字段。
	cfg := Default()
	if err := json.Unmarshal(raw, &cfg); err != nil {
		return s, err
	}
	cfg.normalize()
	s.cfg = cfg
	return s, nil
}

// normalizeOCR 清理识别服务参数。用户可能手改过 config.json，
// 一个带空格的地址或奇怪的模式名会让识别永远失败，这里统一收口。
func normalizeOCR(o *OCRConfig) {
	d := Default().OCR
	o.BaseURL = strings.TrimSpace(o.BaseURL)
	if o.BaseURL == "" {
		o.BaseURL = d.BaseURL
	}
	// 允许用户直接粘贴 vLLM 的根地址（不带 /v1 也常见），统一补上。
	if !strings.HasSuffix(o.BaseURL, "/v1") && !strings.Contains(o.BaseURL, "/v1/") {
		o.BaseURL = strings.TrimRight(o.BaseURL, "/") + "/v1"
	}
	o.BaseURL = strings.TrimRight(o.BaseURL, "/")
	o.Model = strings.TrimSpace(o.Model)
	if o.Model == "" {
		o.Model = d.Model
	}
	o.Prompt = strings.TrimSpace(o.Prompt)
	if o.Prompt == "" {
		o.Prompt = d.Prompt
	}
	if o.Mode != "always" && o.Mode != "fallback" {
		o.Mode = "fallback"
	}
	if o.TimeoutSec <= 0 {
		o.TimeoutSec = d.TimeoutSec
	}
	if o.TimeoutSec > 600 {
		o.TimeoutSec = 600
	}
	if o.MaxChars <= 0 {
		o.MaxChars = d.MaxChars
	}
	if o.MaxChars < 200 {
		o.MaxChars = 200
	}
}

// normalizeBackground 把背景设置收进合法区间。
//
// 这里的值会直接进 CSS（filter/opacity），不合法的数字会让整个页面糊成一片，
// 所以在入口就把范围卡死，而不是指望前端每个入口都传对。
func normalizeBackground(b *BackgroundConfig) {
	if b.Kind != "image" && b.Kind != "video" {
		b.Kind = "none"
	}
	if b.Kind == "none" {
		b.File = ""
	}
	// 只允许 data/background 下的纯文件名：挡掉 ../ 与绝对路径。
	b.File = strings.TrimSpace(b.File)
	if strings.ContainsAny(b.File, `/\`) || strings.Contains(b.File, "..") {
		b.File = ""
		b.Kind = "none"
	}
	if b.Kind != "none" && b.File == "" {
		b.Kind = "none"
	}
	b.Opacity = clampInt(b.Opacity, 0, 100)
	b.Dim = clampInt(b.Dim, 0, 100)
	b.Blur = clampInt(b.Blur, 0, 40)
	if b.Fit != "contain" {
		b.Fit = "cover"
	}
}

func clampInt(v, lo, hi int) int {
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}

func (c *Config) normalize() {
	d := Default()
	if c.Server.Access == "" {
		c.Server.Access = "local"
	}
	if c.Server.Access != "lan" {
		c.Server.Access = "local"
	}
	if len(c.Server.Token) < 12 {
		c.Server.Token = NewToken()
	}
	if c.Capture.IntervalMS < 200 {
		c.Capture.IntervalMS = d.Capture.IntervalMS
	}
	if c.Capture.MaxWidth < 480 {
		c.Capture.MaxWidth = d.Capture.MaxWidth
	}
	if c.Capture.JPEGQuality < 40 {
		c.Capture.JPEGQuality = d.Capture.JPEGQuality
	}
	if strings.TrimSpace(c.Capture.Hotkey) == "" {
		c.Capture.Hotkey = d.Capture.Hotkey
	}
	normalizeOCR(&c.OCR)
	if c.Agent.Permission == "" {
		c.Agent.Permission = "remind"
	}
	if c.Agent.Permission != "all" && c.Agent.Permission != "remind" && c.Agent.Permission != "review" {
		c.Agent.Permission = "remind"
	}
	if c.GitHub.Repo == "" {
		c.GitHub.Repo = "tangyuan9325/ClassNote"
	}
	normalizeGitHub(&c.GitHub)
	if c.ASR.Mode == "" {
		c.ASR.Mode = "local"
	}
	if c.ASR.LocalPort == 0 {
		c.ASR.LocalPort = 18095
	}
	c.ASR.Mirror = strings.TrimSpace(c.ASR.Mirror)
	if c.ASR.Mirror != "" && !strings.HasPrefix(c.ASR.Mirror, "https://") {
		c.ASR.Mirror = "" // 只允许 https，别让配置里能写 file:// 或内网地址
	}
	if c.ASR.SampleRate == 0 {
		c.ASR.SampleRate = d.ASR.SampleRate
	}
	if c.ASR.ChunkSec <= 0 {
		c.ASR.ChunkSec = d.ASR.ChunkSec
	}
	if c.ASR.SilenceMS <= 0 {
		c.ASR.SilenceMS = d.ASR.SilenceMS
	}
	if c.ASR.Threshold <= 0 {
		c.ASR.Threshold = d.ASR.Threshold
	}
	if c.Provider.TimeoutSec <= 0 {
		c.Provider.TimeoutSec = d.Provider.TimeoutSec
	}
	if c.Provider.MaxTokens <= 0 {
		c.Provider.MaxTokens = d.Provider.MaxTokens
	}
	if c.WebAI.ReplyTimeout <= 0 {
		c.WebAI.ReplyTimeout = d.WebAI.ReplyTimeout
	}
	if c.Integ.ClassIsland.PollMS <= 0 {
		c.Integ.ClassIsland.PollMS = d.Integ.ClassIsland.PollMS
	}
	if c.UI.Theme == "" {
		c.UI.Theme = d.UI.Theme
	}
	if c.UI.Style == "" {
		c.UI.Style = "legacy"
	}
	if c.UI.Style != "dsh" && c.UI.Style != "legacy" {
		c.UI.Style = "legacy"
	}
	normalizeBackground(&c.UI.Background)
	if c.Agent.MaxSteps <= 0 || c.Agent.MaxSteps > 12 {
		c.Agent.MaxSteps = 6
	}

	if c.UI.FontScale <= 0 {
		c.UI.FontScale = 100
	}
	if len(c.Lesson.Subjects) == 0 {
		c.Lesson.Subjects = d.Lesson.Subjects
	}
	if c.Version == 0 {
		c.Version = d.Version
	}
}

// Get 返回配置副本。
func (s *Store) Get() Config {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.cfg
}

// Update 在写锁内修改配置并落盘。
func (s *Store) Update(fn func(*Config) error) (Config, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	cp := s.cfg
	if err := fn(&cp); err != nil {
		return s.cfg, err
	}
	cp.normalize()
	s.cfg = cp
	return cp, s.saveLocked()
}

// Save 落盘当前配置。
func (s *Store) Save() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.saveLocked()
}

func (s *Store) saveLocked() error {
	s.cfg.LastRun = time.Now()
	raw, err := json.MarshalIndent(s.cfg, "", "  ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(s.path), 0o755); err != nil {
		return err
	}
	tmp := s.path + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, s.path)
}

// Path 返回配置文件路径。
func (s *Store) Path() string { return s.path }

// Redacted 返回用于前端展示的配置副本（隐藏密钥明文）。
func (s *Store) Redacted() map[string]any {
	c := s.Get()
	key := c.Provider.APIKey
	if key != "" {
		key = maskKey(key)
	}
	asrKey := c.ASR.APIKey
	if asrKey != "" {
		asrKey = maskKey(asrKey)
	}
	ocrKey := c.OCR.APIKey
	if ocrKey != "" {
		ocrKey = maskKey(ocrKey)
	}
	c.Provider.APIKey = key
	c.ASR.APIKey = asrKey
	c.OCR.APIKey = ocrKey
	// GitHub Token 同样要脱敏：它会随 /api/bootstrap 下发到前端，
	// 而局域网模式下任何持访问密钥的设备都能读到。
	ghToken := c.GitHub.Token
	if ghToken != "" {
		ghToken = maskKey(ghToken)
	}
	c.GitHub.Token = ghToken
	return map[string]any{
		"config":     c,
		"hasKey":     s.Get().Provider.APIKey != "",
		"hasASRKey":  s.Get().ASR.APIKey != "",
		"hasGHToken": s.Get().GitHub.Token != "",
	}
}

func maskKey(k string) string {
	if len(k) <= 8 {
		return "••••••"
	}
	return k[:4] + "••••••" + k[len(k)-4:]
}
