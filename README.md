# 🌆 NeonDeck — Synthwave Desktop Audio Player

![Windows](https://img.shields.io/badge/Platform-Windows-00f0ff?style=for-the-badge)
![Electron](https://img.shields.io/badge/Electron-33-9d4edd?style=for-the-badge)
![React](https://img.shields.io/badge/React-18-ff2a85?style=for-the-badge)
![TypeScript](https://img.shields.io/badge/TypeScript-5-ffb703?style=for-the-badge)

**NeonDeck** é um reprodutor de áudio moderno para Windows com estética **Cyber-Studio Synthwave**, construído com **Electron, React, TypeScript e Web Audio API**. Projetado para entregar áudio de alta fidelidade em **MP3, FLAC e WAV** com processamento DSP em 32-bit float e visuais reativos em 60 fps.

---

## ✨ Recursos Principais

- **Formatos Nativos & Streaming Online**: Reprodução com streaming e *seek* precisos para **MP3, FLAC e WAV**, além de busca rápida, reprodução e importação nativa de playlists e Mixes (`PL...`, `RD...`, YouTube Music) via APIs nativas do **YouTube** (InnerTube) e **SoundCloud** (API v2 com streaming HLS completo via `hls.js` e fallback `yt-dlp`), com leitura automática de metadados, capas de álbum e ficha técnica do sinal.
- **Biblioteca Organizada por Fonte**: Seções separadas para **Músicas Baixadas**, **YouTube**, **SoundCloud**, **Histórico**, **Favoritas**, **Fila Atual** e **Playlists**. Ouvir músicas online grava automaticamente no **Histórico**, enquanto o botão **Salvar** guarda suas faixas escolhidas nas pastas **YouTube** / **SoundCloud** (com botões **Limpar YouTube**, **Limpar SoundCloud** e **Limpar Histórico** para remoção em massa; playlists importadas por link criam automaticamente uma playlist dedicada).
- **Equalizador Híbrido (10 Bandas ISO + Paramétrico)**:
  - Sliders de `31 Hz` a `16 kHz` + **curva de resposta interativa em tempo real** (arraste frequência/ganho, use o scroll para fator `Q` e alterne entre `Low Shelf`, `Peaking` e `High Shelf`).
  - **Preamp**, **Bypass A/B sem estalos**, **8 presets de fábrica** (incluindo *Synthwave Outrun*) e **presets customizados salvos**.
- **Rack DSP Completo & Motor Dual-Deck**:
  - **Limiter / Compressor** anti-clipping com medidor de redução de ganho (GR).
  - **Stereo Pan**, **Stereo Width (Mid/Side real)** e **VU Meters L/R** com *peak-hold* e indicador de `CLIP`.
  - **Reverb Synthwave** (Dry/Wet + Decay) e controle de **Velocidade (`0.5x–2.0x`)** com *Pitch Fixo* + modo instantâneo **Slowed + Reverb**.
  - **Crossfade configurável (`0–10 s`)** em motor Dual-Deck e seletor de dispositivo de saída.
- **Visualizador Reativo 60 fps (5 Modos + Tela Imersiva)**:
  1. **Outrun Horizon** — grade 3D neon, sol retrô pulsando no grave e montanhas FFT.
  2. **Neon Spectrum** — 64 barras logarítmicas com *peak-hold* e reflexo no piso.
  3. **Cyber Oscilloscope** — osciloscópio estéreo L/R estilo CRT.
  4. **Orbital Ring** — espectro radial ao redor da capa do álbum.
  5. **Mandala Tunnel** — motor **WebGL em tempo real (GLSL)** com fundo de universo estrelado, resposta dedicada a sub-graves e *kicks*, *tone-mapping* fílmico e **10 estilos psicodélicos** selecionáveis ou em modo **Auto** (*Lótus Fractal*, *Neon Abissal*, *Nebulosa Cósmica*, *Filigrana Sagrada*, *Mosaico Bioluminescente*, *Estrela Solar*, *Raios Cósmicos*, *Olho Místico*, *Fractal Espiral* e *Vitral Barroco*).
- **Experiência Desktop Windows**:
  - **Barra de progresso com Waveform real** (com cache local).
  - **Mini-Player flutuante** compacto (`332×76 px`) com cantos arredondados e sempre no topo.
  - **Bandeja do Sistema (System Tray)**, *Drag & Drop* de arquivos/pastas, playlists persistentes e **teclas de mídia globais do Windows**.

---

## 📥 Download

Baixe a versão pronta para uso (sem precisar instalar nada) na aba **[Releases](https://github.com/Boddah54/NeonDeck/releases)** — basta executar o arquivo `NeonDeck-1.1.0-Portable.exe`.

---

## 🛠️ Rodar a partir do código-fonte

```bash
# 1. Instalar dependências
npm install

# 2. Modo desenvolvimento (Vite + Electron)
npm run dev

# 3. Gerar build de produção
npm run build

# 4. Empacotar executável Windows (.exe)
npm run package
```

## ⌨️ Atalhos Rápidos

| Atalho | Ação |
| --- | --- |
| `Espaço` | Play / Pause |
| `←` / `→` | Retroceder / Avançar 5s |
| `↑` / `↓` | Volume |
| `M` / `S` / `R` | Mute / Shuffle / Repeat |
| `E` / `B` | Abrir Equalizador & DSP / Bypass A/B |
| `1` – `5` / `F` | Trocar Visualizador / Tela Imersiva |
| `Ctrl + M` | Alternar Mini-Player |
| `Ctrl + O` | Importar arquivos |
