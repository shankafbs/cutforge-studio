# CutForge Studio (Açık Kaynak • Free Pro • Portable)

**CutForge Studio**, CapCut Desktop arayüzüne ve iş akışına aşina kullanıcılar için geliştirilmiş, **%100 açık kaynaklı (MIT)**, **filigransız 4K/60 FPS dışa aktarma** sunan, **yapay zeka destekli** ve **taşınabilir (portable)** profesyonel video düzenleyicidir.

## Öne Çıkan Özellikler

- **CapCut Tarzı Tanıdık Arayüz**: Üst bar, sol medya/efekt/AI sekmeleri, ortada canlı tuval önizleme, sağda özellik denetçisi ve altta çok katmanlı zaman çizelgesi.
- **Ücretsiz Pro Araçlar (Filigransız)**:
  - Çok katmanlı Video, Ses, Metin/Altyazı ve Çıkartma zaman çizelgesi
  - Bölme (`Ctrl+B` veya `B` Jilet Aracı), Kırpma (Trim), Mıknatıs Hizalama (Snap), Ripple Silme, Çoğaltma (`Ctrl+D`), Geri Al / Yinele (`Ctrl+Z` / `Ctrl+Y`)
  - Hız kontrolü (`0.25x` – `4x`), Ters Oynatma, Kare Dondurma (Freeze Frame)
  - 10+ Sinematik Filtre, 10+ Pro Video Efekti, 10+ Geçiş Animasyonu, Detaylı Renk & Işık Ayarları
  - 480p / 720p / 1080p / 2K / 4K ve 24 / 30 / 60 FPS **MP4, MOV, WebM, GIF** dışa aktarma (FFmpeg motoru)
- **Yapay Zeka (AI Studio) Özellikleri**:
  - **Otomatik Altyazı & Viral Karaoke**: Metin yapıştırarak veya mikrofonla dikte ederek kelime vurgulu Karaoke altyazılar oluşturma
  - **Akıllı Sessizlik Kesici (FFmpeg `silencedetect`)**: Videodaki konuşma boşluklarını otomatik tespit edip tek tıkla kesme
  - **Arka Plan Silme & Green Screen (Chroma Key)**: Gerçek zamanlı arka plan kaldırma ve yeşil perde temizleme
  - **Çevrimdışı Metinden Sese (TTS)**: Windows sistem sesleriyle internet gerektirmeden doğrudan zaman çizelgesine seslendirme ekleme
  - **AI Kurgu Asistanı**: Google Gemini API (ücretsiz katman) veya %100 yerel **Ollama** desteğiyle senaryo, başlık ve hook üretimi
- **Taşınabilir (Portable)**:
  - `resources/bin/` içinde gömülü `ffmpeg.exe` ve `ffprobe.exe` ile gelir.
  - USB belleğe veya herhangi bir klasöre kopyalayıp kurulumsuz olarak istediğiniz Windows bilgisayarda çalıştırabilirsiniz.

## Geliştirme ve Paketleme Komutları

```bash
# Geliştirme modunda çalıştır
npm run dev

# Üretim derlemesi (React + Electron)
npm run build

# Portable .exe ve taşınabilir klasör oluştur (release/ klasörüne çıkar)
npm run pack:portable
```

## Klavye Kısayolları

| Kısayol | İşlev |
|---|---|
| `Space` | Oynat / Duraklat |
| `V` | Seçim Aracı |
| `B` | Jilet (Bölme) Aracı |
| `Ctrl + B` | Oynatma Çubuğundan Böl |
| `Ctrl + D` | Seçili Klibi Çoğalt |
| `Delete` | Seçili Klibi Sil |
| `Ctrl + Z` / `Ctrl + Y` | Geri Al / Yinele |
| `←` / `→` | 1 Kare Geri / İleri |

## Lisans

MIT Lisansı ile tamamen açık kaynaklıdır.
