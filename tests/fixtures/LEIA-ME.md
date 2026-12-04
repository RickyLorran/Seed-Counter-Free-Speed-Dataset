# Fotos e modelos de teste

As fotos de sementes e o modelo `.onnx` de exemplo usados nos testes automáticos **não são publicados** neste repositório.
Para rodar os testes completos, coloque nesta pasta:

- `IMG_5724.jpg`: close-up com 10 sementes;
- `IMG_5620.jpg`: bandeja densa (cerca de 600 sementes);
- `bandeja_rec1.jpg`: recorte de bandeja;
- `modelo/modelo_sementes.onnx` e `modelo/modelo_sementes_meta.onnx`: modelo YOLO exportado pelo caderno do Colab.

Sem esses arquivos, `node --test tests/core.test.js` roda normalmente e pula o teste que precisa do modelo.
