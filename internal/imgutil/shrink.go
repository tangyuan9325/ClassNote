// Package imgutil 放跨平台的小图像处理：缩放与重新编码。
//
// 单独拆出来是因为它要同时被截图（Windows）与识别客户端（跨平台）用，
// 放进 capture 会把 ocr 也拖进 syscall 依赖。
package imgutil

import (
	"bytes"
	"errors"
	"image"
	"image/draw"
	"image/jpeg"
)

// BoxRGBA 按面积平均缩到 maxW 宽（只缩不放）。
//
// 原来是最近邻取样：1600→1152 这种比例下，一像素宽的字会被整行丢掉，
// 识别模型看到的就是断笔画。面积平均在同样的尺寸下保住了笔画，
// 输出图反而更小（噪点少，JPEG 更好压）。
func BoxRGBA(src *image.RGBA, maxW int) *image.RGBA {
	if src == nil {
		return nil
	}
	b := src.Bounds()
	w, h := b.Dx(), b.Dy()
	if maxW <= 0 || w <= maxW || h <= 0 {
		return src
	}
	ratio := float64(w) / float64(maxW)
	nw := maxW
	nh := int(float64(h)/ratio + 0.5)
	if nh < 1 {
		nh = 1
	}
	dst := image.NewRGBA(image.Rect(0, 0, nw, nh))
	sw, sh := src.Stride, src.Pix
	dsh, db := dst.Stride, dst.Pix

	for y := 0; y < nh; y++ {
		y0 := int(float64(y) * ratio)
		y1 := int(float64(y+1)*ratio + 0.5)
		if y1 <= y0 {
			y1 = y0 + 1
		}
		if y1 > h {
			y1 = h
		}
		for x := 0; x < nw; x++ {
			x0 := int(float64(x) * ratio)
			x1 := int(float64(x+1)*ratio + 0.5)
			if x1 <= x0 {
				x1 = x0 + 1
			}
			if x1 > w {
				x1 = w
			}
			var r, g, bl, a, n uint32
			for yy := y0; yy < y1; yy++ {
				row := yy * sw
				for xx := x0; xx < x1; xx++ {
					i := row + xx*4
					if i < 0 || i+3 >= len(sh) {
						continue
					}
					r += uint32(sh[i])
					g += uint32(sh[i+1])
					bl += uint32(sh[i+2])
					a += uint32(sh[i+3])
					n++
				}
			}
			o := (y)*dsh + x*4
			if n == 0 {
				continue
			}
			db[o] = uint8(r / n)
			db[o+1] = uint8(g / n)
			db[o+2] = uint8(bl / n)
			db[o+3] = uint8(a / n)
		}
	}
	return dst
}

// FitJPEG 把一段 JPEG 缩到 maxW 宽后重新编码。
//
// 已经够小时原样返回（不解码、不重编码），避免每页白花几十毫秒。
func FitJPEG(raw []byte, maxW, quality int) ([]byte, int, int, error) {
	if len(raw) == 0 {
		return nil, 0, 0, errors.New("图片为空")
	}
	cfg, err := jpeg.DecodeConfig(bytes.NewReader(raw))
	if err != nil {
		return nil, 0, 0, err
	}
	if maxW <= 0 || cfg.Width <= maxW {
		return raw, cfg.Width, cfg.Height, nil
	}
	img, err := jpeg.Decode(bytes.NewReader(raw))
	if err != nil {
		return nil, 0, 0, err
	}
	var src *image.RGBA
	if r, ok := img.(*image.RGBA); ok {
		src = r
	} else {
		b := img.Bounds()
		src = image.NewRGBA(image.Rect(0, 0, b.Dx(), b.Dy()))
		// image/draw 对 YCbCr 有专门的快路径，比逐像素 Set 快一个数量级。
		draw.Draw(src, src.Bounds(), img, b.Min, draw.Src)
	}
	dst := BoxRGBA(src, maxW)
	if quality <= 0 || quality > 100 {
		quality = 82
	}
	var buf bytes.Buffer
	buf.Grow(len(raw) / 2)
	if err := jpeg.Encode(&buf, dst, &jpeg.Options{Quality: quality}); err != nil {
		return nil, 0, 0, err
	}
	return buf.Bytes(), dst.Bounds().Dx(), dst.Bounds().Dy(), nil
}
