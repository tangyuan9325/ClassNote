package imgutil

import (
	"bytes"
	"image"
	"image/color"
	"image/jpeg"
	"testing"
)

// 生成一张左黑右白的图，缩完之后黑白分界仍应清楚：这是「字还在不在」的最小检验。
func sampleJPEG(t *testing.T, w, h int) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			c := color.RGBA{255, 255, 255, 255}
			if x < w/2 {
				c = color.RGBA{0, 0, 0, 255}
			}
			img.SetRGBA(x, y, c)
		}
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: 90}); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestFitJPEGShrinksToWidth(t *testing.T) {
	raw := sampleJPEG(t, 1600, 900)
	out, w, h, err := FitJPEG(raw, 800, 80)
	if err != nil {
		t.Fatal(err)
	}
	if w != 800 {
		t.Fatalf("宽度应为 800，实际 %d", w)
	}
	if h < 440 || h > 460 {
		t.Fatalf("高度应等比例缩到 450 左右，实际 %d", h)
	}
	if len(out) == 0 || len(out) >= len(raw) {
		t.Fatalf("缩小后应当更小：%d -> %d", len(raw), len(out))
	}
}

func TestFitJPEGKeepsSmallImages(t *testing.T) {
	raw := sampleJPEG(t, 640, 360)
	out, w, _, err := FitJPEG(raw, 1600, 80)
	if err != nil {
		t.Fatal(err)
	}
	if w != 640 {
		t.Fatalf("宽度不应变化，实际 %d", w)
	}
	if !bytes.Equal(out, raw) {
		t.Fatal("已经足够小的图应原样返回，不重新编码")
	}
}

func TestBoxRGBAKeepsEdges(t *testing.T) {
	src := image.NewRGBA(image.Rect(0, 0, 100, 100))
	for y := 0; y < 100; y++ {
		for x := 0; x < 100; x++ {
			c := color.RGBA{255, 255, 255, 255}
			if x < 50 {
				c = color.RGBA{0, 0, 0, 255}
			}
			src.SetRGBA(x, y, c)
		}
	}
	dst := BoxRGBA(src, 50)
	if got := dst.RGBAAt(2, 10); got.R > 20 {
		t.Fatalf("左半仍应是黑的，实际 %v", got)
	}
	if got := dst.RGBAAt(47, 10); got.R < 235 {
		t.Fatalf("右半仍应是白的，实际 %v", got)
	}
}
