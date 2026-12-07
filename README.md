<p align="center"><img src="assets/logo.svg" width="96" alt="Seed Counter"></p>

<h1 align="center">Seed Counter · Free Speed Dataset</h1>

<p align="center">
Anote sementes nas fotos, monte o seu banco de imagens, treine um modelo <b>YOLO</b> de graça no Google Colab
e conte sementes automaticamente, até ao vivo pela webcam.<br>
<b>Sem instalar nada · funciona offline · as fotos nunca saem do seu computador.</b>
</p>

<p align="center">
<a href="https://rickylorran.github.io/Seed-Counter-Free-Speed-Dataset/"><b>🌐 Usar online</b></a> ·
<a href="../../releases/latest"><b>⬇️ Baixar o app</b></a> ·
<a href="https://colab.research.google.com/github/RickyLorran/Seed-Counter-Free-Speed-Dataset/blob/main/colab/treinar_yolo_sementes.ipynb"><b>🚀 Abrir o caderno de treino no Colab</b></a>
</p>

![Tela inicial do Seed Counter](assets/tela_light.png)

## O que ele faz

- **Carregar fotos** em JPG, PNG ou HEIC (iPhone).
- **Seleção automática** das sementes por visão computacional:
  - separa a semente do fundo;
  - corta sementes grudadas;
  - aprende o formato a partir de fotos de referência.
- **Ferramentas de anotação:** varinha mágica, caixas manuais, classes, ficha de dados e aviso de caixas duplicadas.
- **Área útil:** desenhe a bandeja e só o que está dentro é contado.
- **Exportar o ZIP no formato YOLO**, pronto para treinar.
- **Treinar no Google Colab** com YOLO26, YOLO11 ou YOLOv8 (tamanhos n a x). O caderno é explicado para quem nunca programou.
  - Ele **mede o tamanho das suas sementes** e escolhe sozinho entre treinar com a foto inteira ou com **recortes na resolução original**, o melhor para sementes pequenas e bandejas cheias.
  - O Seed Counter lê essa escolha do próprio arquivo do modelo e conta do mesmo jeito.
- **Usar o modelo treinado** (`.onnx`) dentro do app, com o botão roxo **SELECIONAR COM MODELO**. Usa a placa de vídeo quando o computador tem uma.
- **Contar ao vivo** pela webcam ou pela câmera do celular, e capturar quadros para anotar.
- **Funciona no PC, no celular (Android) e como programa de Windows.**

## Como usar

| Onde | Como |
|---|---|
| **Online (mais fácil)** | Abra **[rickylorran.github.io/Seed-Counter-Free-Speed-Dataset/](https://rickylorran.github.io/Seed-Counter-Free-Speed-Dataset/)**. Funciona no PC e no celular, e depois da primeira visita funciona até sem internet. Para instalar como app, use o ícone de instalar na barra de endereço (PC) ou *⋮ → Instalar app* (Android). As fotos continuam só no seu aparelho. |
| **Qualquer PC** | Baixe o `seed-counter.html` em [Releases](../../releases/latest) e abra no Chrome ou Edge. É um arquivo só e funciona sem internet. |
| **Windows** | Baixe o `SeedCounter.exe` em [Releases](../../releases/latest) e dê dois cliques. Não precisa instalar. Na primeira vez, se o Windows mostrar um aviso, clique em *Mais informações → Executar assim mesmo*. |
| **Android** | Abra o `seed-counter.html` no Chrome e use *⋮ → Adicionar à tela inicial*. |

### O caminho completo

1. **Anote** umas 30 a 50 fotos no Seed Counter. A seleção automática faz a maior parte e você corrige o resto.
2. Clique em **Exportar ZIP para YOLO**.
3. Abra o [caderno do Colab](https://colab.research.google.com/github/RickyLorran/Seed-Counter-Free-Speed-Dataset/blob/main/colab/treinar_yolo_sementes.ipynb), ligue a GPU (*Ambiente de execução → Alterar o tipo → T4 GPU*) e use *Executar tudo*. Na etapa 3, envie o ZIP.
4. No fim, o caderno salva no seu Google Drive:
   - **`modelo_sementes.onnx`:** o arquivo que você insere no Seed Counter;
   - **`modelo_sementes.pt`:** para Python, para treinar de novo e para o Roboflow.
5. No Seed Counter, insira o `.onnx` e use **SELECIONAR COM MODELO** ou **Contar ao vivo com a webcam**.
6. **Para melhorar o modelo:** use-o para pré-marcar fotos novas, corrija os erros e treine de novo.

## Para quem quer mexer no código

```bash
node build.js                               # monta dist/seed-counter.html (um arquivo só, com tudo embutido)
node --test tests/core.test.js              # testes do motor
node pages.js                               # atualiza a versão online (pasta docs/, GitHub Pages)
cd desktop && npm install && npm run dist   # gera desktop/out/SeedCounter.exe
python colab/build_notebook.py              # gera o caderno colab/treinar_yolo_sementes.ipynb
```

| Pasta | O que tem |
|---|---|
| `src/core.js` | o motor: segmentação, separação de sementes grudadas, modelo de forma, leitura do YOLO e exportação |
| `src/app.js`, `src/app.html` | a interface (PC e celular) |
| `colab/` | o gerador do caderno de treino |
| `desktop/` | o programa para Windows (Electron) |
| `tests/` | testes automáticos. As fotos de teste não são publicadas; veja `tests/fixtures/LEIA-ME.md` |

## Licença

O código é **MIT**: veja [`LICENSE`](LICENSE). Os componentes de terceiros têm licenças próprias, listadas em [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md). Um ponto importante: os modelos treinados com o Ultralytics YOLO seguem a licença **AGPL-3.0**.
