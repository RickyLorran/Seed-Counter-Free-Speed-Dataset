# Componentes de terceiros

O código do Seed Counter é MIT (veja `LICENSE`). O app embute ou usa estes componentes, cada um com a sua licença:

| Componente | Onde | Licença |
|---|---|---|
| [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) | `src/vendor/` (roda o modelo YOLO no navegador) | MIT |
| [libheif-js](https://github.com/catdad-experiments/libheif-js) / [libheif](https://github.com/strukturag/libheif) | `src/vendor/` (abre fotos HEIC do iPhone) | LGPL-3.0 |
| Fontes [Barlow](https://github.com/jpt/barlow) e [IBM Plex Mono](https://github.com/IBM/plex) | `src/brand/` | SIL Open Font License 1.1 (`src/brand/fonts-OFL.txt`) |
| [Electron](https://github.com/electron/electron) | programa para Windows (`desktop/`) | MIT |
| [Ultralytics YOLO](https://github.com/ultralytics/ultralytics) | caderno do Colab (instalado no Colab, não incluído aqui) | AGPL-3.0 |

**Atenção sobre o YOLO:** os modelos treinados com o Ultralytics (YOLO26, YOLO11, YOLOv8) seguem a licença AGPL-3.0 da Ultralytics. Para uso comercial fechado, a Ultralytics oferece uma licença empresarial.
