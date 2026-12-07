# Gera colab/treinar_yolo_sementes.ipynb (notebook para leigos: formulário + "Executar tudo").
import nbformat as nbf, os
AQUI = os.path.dirname(os.path.abspath(__file__))
nb = nbf.v4.new_notebook()
nb.metadata = {"colab": {"provenance": [], "toc_visible": True, "gpuType": "T4"}, "accelerator": "GPU",
               "kernelspec": {"name": "python3", "display_name": "Python 3"}, "language_info": {"name": "python"}}
C = []
md = lambda s: C.append(nbf.v4.new_markdown_cell(s.strip()))
code = lambda s: C.append(nbf.v4.new_code_cell(s.strip()))

md(r"""
# 🌱 Treinar um modelo YOLO com as suas fotos de sementes

Este caderno pega o **arquivo ZIP exportado pelo Seed Counter** e transforma em um **modelo que conta sementes sozinho**.
Você **não precisa saber programar**: é só escolher as opções no formulário e mandar executar.

## Como usar — 3 passos

1. **Ligue a placa de vídeo (GPU):** no menu **Ambiente de execução → Alterar o tipo de ambiente de execução**, escolha **GPU** (por exemplo *T4*, que é gratuita) e clique em **Salvar**.
   *Sem GPU o treino fica 20 a 50 vezes mais lento.*
2. **Preencha o formulário "1️⃣ Suas escolhas"** logo abaixo. Na dúvida, deixe tudo como está — os padrões funcionam bem.
3. No menu, clique em **Ambiente de execução → Executar tudo** (ou `Ctrl+F9`).
   O caderno vai pedir para **conectar o seu Google Drive** (é lá que o modelo fica salvo) e, se você escolheu, para **enviar o ZIP**.

Ao final você terá, numa pasta do seu Drive:
- **`modelo_sementes.pt`** — o modelo no formato do Python (para treinar de novo ou usar em programas Python);
- **`modelo_sementes.onnx`** — a versão **universal**: é este que você insere no **Seed Counter** (botão roxo *Selecionar com modelo*), e também roda em outros programas e máquinas;
- **`relatorio.html`** — o resultado explicado em português (quantas sementes ele acerta);
- **`modelo_sementes.tflite`** — versão para celular (se você marcar a opção).

> ⏱️ **Quanto demora?** Com GPU T4 e ~50 fotos: de 10 a 40 minutos no modo *Normal*, dependendo do tamanho escolhido.
> Pode deixar rodando — se a conexão cair, o que já foi treinado fica salvo no Drive (veja a opção *Retomar* no formulário).
""")

md(r"""
## 🤔 Qual escolher? (guia rápido)

### Versão do YOLO
| Versão | Quando escolher |
|---|---|
| **YOLO26** ⭐ | **A mais nova (2026) e a recomendada.** Mais rápida no celular e no computador, com a mesma ou melhor precisão. Comece por ela. |
| **YOLO11** | A geração anterior, muito usada e testada. Boa se alguém da equipe já usa YOLO11 e você quer comparar. |
| **YOLOv8** | Mais antiga. Só se algum programa que vai usar o modelo exigir especificamente a v8. |

### Tamanho do modelo — o mais importante
Pense em **tamanhos de "cérebro"**: quanto maior, mais detalhes ele aprende, mas **mais lento para treinar e para usar**, e **mais fotos ele precisa** para não "decorar" as suas.

| Tamanho | Velocidade | Precisão | Precisa de quantas fotos? | Exemplo de uso |
|---|---|---|---|---|
| **N — Nano** | ⚡⚡⚡⚡⚡ | ★★☆☆☆ | poucas (20+) | Contar no **celular**, testar a ideia rapidinho |
| **S — Pequeno** ⭐ | ⚡⚡⚡⚡ | ★★★☆☆ | 30+ | **Melhor ponto de partida.** Celular moderno ou computador comum |
| **M — Médio** | ⚡⚡⚡ | ★★★★☆ | 80+ | Computador do laboratório; sementes muito amontoadas |
| **L — Grande** | ⚡⚡ | ★★★★☆ | 150+ | Precisão máxima no computador, sem pressa |
| **X — Extra grande** | ⚡ | ★★★★★ | 300+ | Só para bancos grandes; ganho pequeno sobre o L |

**Regra prática:** comece com **S**. Se o relatório mostrar que ele erra muito nas fotos mais cheias de sementes **e** você tiver bastante foto, tente **M**.
Pular direto para **L** ou **X** com poucas fotos costuma **piorar**, não melhorar.

### Capricho (quantas rodadas de estudo)
- **Teste rápido (20 rodadas):** só para ver se tudo funciona. O modelo sai fraco.
- **Normal (100 rodadas)** ⭐: o recomendado.
- **Caprichado (200 rodadas):** às vezes ganha um pouco; demora o dobro. O treino **para sozinho** se parar de melhorar.

### Resolução e recortes
O YOLO **reduz a foto** antes de olhar para ela. Se a semente ficar **pequena demais** depois da redução (menos de ~25 px),
ele deixa de enxergar detalhes — principalmente onde as sementes se encostam. O caderno **mede as suas sementes** e mostra,
na etapa 4️⃣, de quantos pixels cada semente fica em cada opção.

- **Automática** ⭐: o caderno escolhe sozinho entre:
  - **Foto inteira** numa resolução em que a semente fique com ~40 px (até 1600 px), ou
  - **Recortes na resolução original**: a foto é cortada em pedaços de 960 px **sem reduzir nada**, com sobreposição entre eles.
    É o que dá mais qualidade para **sementes pequenas** ou **bandejas muito cheias**; o treino e a contagem ficam mais lentos.
- Você pode forçar uma opção no formulário (por exemplo, **Recortes** para máxima qualidade em sementes pequenas).
- **1920**: qualidade máxima com foto inteira; precisa de mais memória de GPU (pode faltar na T4 com tamanho M ou maior).

O Seed Counter lê do arquivo do modelo qual opção foi usada e **conta do mesmo jeito** — não precisa configurar nada lá.
""")

code(r'''
#@title 1️⃣ Suas escolhas { display-mode: "form" }
#@markdown **Versão do YOLO** (na dúvida: YOLO26)
VERSAO = "YOLO26 — a mais nova (recomendada)" #@param ["YOLO26 — a mais nova (recomendada)", "YOLO11 — anterior, muito testada", "YOLOv8 — antiga, máxima compatibilidade"]
#@markdown **Tamanho do modelo** (na dúvida: S)
TAMANHO = "S — Pequeno: bom equilíbrio (recomendado)" #@param ["N — Nano: o mais rápido, ideal para celular", "S — Pequeno: bom equilíbrio (recomendado)", "M — Médio: mais preciso, mais lento", "L — Grande: alta precisão, bem mais lento", "X — Extra grande: máximo, muito lento (bancos grandes)"]
#@markdown **Capricho do treino**
CAPRICHO = "Normal — 100 rodadas (recomendado)" #@param ["Teste rápido — 20 rodadas (só para ver se funciona)", "Normal — 100 rodadas (recomendado)", "Caprichado — 200 rodadas (mais lento)"]
#@markdown **Resolução das fotos no treino**
RESOLUCAO = "Automática (recomendado)" #@param ["Automática (recomendado)", "640", "960", "1280", "1600", "1920"]
#@markdown **Recortes na resolução original** (máxima qualidade para sementes pequenas — veja o guia acima)
RECORTES = "Automático (recomendado)" #@param ["Automático (recomendado)", "Sim — recortes de 960 px na resolução original", "Não — foto inteira"]
#@markdown ---
#@markdown **De onde vem o ZIP exportado pelo Seed Counter?**
ORIGEM_DO_ZIP = "Enviar do meu computador" #@param ["Enviar do meu computador", "Está no meu Google Drive"]
#@markdown Se estiver no Drive, o caminho dentro de "Meu Drive" (ex.: `Sementes/dataset_sementes.zip`):
CAMINHO_NO_DRIVE = "Sementes/dataset_sementes.zip" #@param {type:"string"}
#@markdown ---
#@markdown **Nome do projeto** (vira o nome da pasta no Drive)
NOME_DO_PROJETO = "girassol" #@param {type:"string"}
#@markdown Gerar também a versão para **celular** (TFLite)? Leva alguns minutos a mais.
EXPORTAR_CELULAR = False #@param {type:"boolean"}
#@markdown Marque só se um treino anterior **deste mesmo projeto** foi interrompido e você quer **continuar de onde parou**:
RETOMAR_TREINO_INTERROMPIDO = False #@param {type:"boolean"}

print("✅ Escolhas registradas:")
for k in ["VERSAO", "TAMANHO", "CAPRICHO", "RESOLUCAO", "RECORTES", "ORIGEM_DO_ZIP", "NOME_DO_PROJETO", "EXPORTAR_CELULAR"]:
    print(f"   • {k.replace('_', ' ').title()}: {globals()[k]}")
''')

code(r'''
#@title 2️⃣ Preparar o ambiente (GPU, programas e Google Drive) { display-mode: "form" }
import os, sys, subprocess, shutil, json, random, time, zipfile, glob, re, datetime
MODO_TESTE = os.environ.get("NB_TESTE") == "1"   # usado só para testar o caderno fora do Colab
if MODO_TESTE and os.environ.get("NB_CELULAR") == "1": EXPORTAR_CELULAR = True

def aviso(msg): print("⚠️  " + msg)
def ok(msg): print("✅ " + msg)

os.environ["YOLO_VERBOSE"] = "False"   # menos texto técnico na tela
# programas
try:
    import ultralytics
except ImportError:
    print("Instalando o YOLO (Ultralytics)… (1–2 minutos)")
    subprocess.run([sys.executable, "-m", "pip", "install", "-q", "ultralytics"], check=True)
    import ultralytics
import torch
ok(f"YOLO (Ultralytics {ultralytics.__version__}) pronto")

# GPU
TEM_GPU = torch.cuda.is_available()
if TEM_GPU:
    ok(f"Placa de vídeo encontrada: {torch.cuda.get_device_name(0)}")
else:
    aviso("NENHUMA PLACA DE VÍDEO (GPU) LIGADA. O treino vai ser MUITO lento.")
    aviso("Para ligar: menu 'Ambiente de execução' → 'Alterar o tipo de ambiente de execução' → GPU → Salvar,")
    aviso("e depois 'Ambiente de execução' → 'Executar tudo' de novo.")

# Google Drive (onde tudo fica salvo)
if MODO_TESTE:
    DRIVE = os.environ.get("NB_DRIVE", "/tmp/drive_teste/MyDrive")
    os.makedirs(DRIVE, exist_ok=True)
else:
    from google.colab import drive
    drive.mount("/content/drive")
    DRIVE = "/content/drive/MyDrive"
projeto = re.sub(r"[^\w\-]+", "_", NOME_DO_PROJETO.strip() or "sementes")
PASTA = os.path.join(DRIVE, "Treinos_YOLO", projeto)
os.makedirs(PASTA, exist_ok=True)
ok(f"Os resultados vão ficar no seu Drive em:  Meu Drive/Treinos_YOLO/{projeto}")
''' + "\n\n" + open(os.path.join(AQUI, "recortes.py"), encoding="utf-8").read())

code(r'''
#@title 3️⃣ Receber e conferir o ZIP do Seed Counter { display-mode: "form" }
TRAB = "/content/trabalho" if not MODO_TESTE else os.environ.get("NB_TRAB", "/tmp/nb_trabalho")
shutil.rmtree(TRAB, ignore_errors=True); os.makedirs(TRAB)
zip_local = os.path.join(TRAB, "dataset.zip")

if MODO_TESTE:
    shutil.copy(os.environ["NB_ZIP"], zip_local)
elif ORIGEM_DO_ZIP.startswith("Enviar"):
    from google.colab import files
    print("👉 Clique em 'Escolher arquivos' e selecione o ZIP exportado pelo Seed Counter.")
    up = files.upload()
    if not up: raise SystemExit("Nenhum arquivo enviado. Execute esta etapa de novo e escolha o ZIP.")
    nome = next(iter(up)); open(zip_local, "wb").write(up[nome])
else:
    origem = os.path.join(DRIVE, CAMINHO_NO_DRIVE.strip().lstrip("/"))
    if not os.path.exists(origem):
        raise SystemExit(f"Não achei o arquivo no Drive: Meu Drive/{CAMINHO_NO_DRIVE}\n"
                         "Confira o caminho no formulário (maiúsculas, acentos e a pasta).")
    shutil.copy(origem, zip_local)

BRUTO = os.path.join(TRAB, "bruto")
with zipfile.ZipFile(zip_local) as z: z.extractall(BRUTO)
# acha a pasta que contém images/ e labels/ (o ZIP pode vir dentro de outra pasta)
raiz = None
for d, sub, _ in os.walk(BRUTO):
    if "images" in sub and "labels" in sub: raiz = d; break
if not raiz:
    raise SystemExit("Este ZIP não parece ter vindo do Seed Counter (faltam as pastas 'images' e 'labels').\n"
                     "No Seed Counter, use o botão 'Exportar ZIP para YOLO'.")

EXT = (".jpg", ".jpeg", ".png", ".bmp", ".webp", ".tif", ".tiff")
imagens = sorted(p for p in glob.glob(os.path.join(raiz, "images", "*")) if p.lower().endswith(EXT))
classes = [l.strip() for l in open(os.path.join(raiz, "classes.txt"), encoding="utf-8") if l.strip()] \
          if os.path.exists(os.path.join(raiz, "classes.txt")) else ["semente"]

import cv2
pares, sem_rotulo, caixas_total, caixas_por_img = [], [], 0, {}
SEMENTES_PX, LADOS = [], []          # tamanho de cada semente (lado maior, em pixels da foto) e lado maior das fotos
for im in imagens:
    base = os.path.splitext(os.path.basename(im))[0]
    lb = os.path.join(raiz, "labels", base + ".txt")
    if not os.path.exists(lb): sem_rotulo.append(os.path.basename(im)); continue
    linhas = [l.split() for l in open(lb) if l.strip()]
    foto = cv2.imread(im)
    if foto is None: aviso(f"Não consegui abrir {os.path.basename(im)} — ignorada."); continue
    Hf, Wf = foto.shape[:2]; LADOS.append(max(Wf, Hf))
    for l in linhas:
        if len(l) == 5: SEMENTES_PX.append(max(float(l[3]) * Wf, float(l[4]) * Hf))
    caixas_por_img[im] = len(linhas); caixas_total += len(linhas); pares.append((im, lb))

print(f"📦 Fotos no ZIP: {len(imagens)}  |  com anotação: {len(pares)}  |  sementes anotadas: {caixas_total}")
print(f"🏷️  Classes: {', '.join(classes)}")
if sem_rotulo: aviso(f"{len(sem_rotulo)} foto(s) sem arquivo de anotação serão ignoradas: {', '.join(sem_rotulo[:5])}{'…' if len(sem_rotulo) > 5 else ''}")
vazias = [os.path.basename(p) for p, n in caixas_por_img.items() if n == 0]
if vazias: print(f"ℹ️  {len(vazias)} foto(s) sem nenhuma semente (servem para ensinar o que NÃO é semente).")
if len(pares) < 3:
    raise SystemExit("São necessárias pelo menos 3 fotos anotadas para treinar. Anote mais fotos no Seed Counter e exporte de novo.")
if len(pares) < 20:
    aviso(f"Só {len(pares)} fotos: dá para testar, mas o modelo tende a ficar fraco. O ideal é 30 ou mais.")
if caixas_total == 0:
    raise SystemExit("Nenhuma semente anotada no ZIP. Confira se você clicou em 'Detectar' / anotou antes de exportar.")
ok("ZIP conferido")
''')

code(r'''
#@title 4️⃣ Medir as sementes e preparar o treino (foto inteira ou recortes) { display-mode: "form" }
#@markdown O caderno mede **de quantos pixels** as suas sementes ficam em cada opção e escolhe a melhor (ou usa a sua escolha).
#@markdown Depois separa **80%** das fotos para o modelo estudar, **10%** para ajustar e **10%** que ele **nunca vê**
#@markdown (é com elas que o relatório mede o acerto de verdade). A separação é **por foto**: recortes de uma foto nunca
#@markdown aparecem no treino e no teste ao mesmo tempo.
import numpy as np
from IPython.display import display, HTML
ALVO_PX = 40                        # semente com ~40 px: o YOLO enxerga bem os detalhes e as frestas
SEMENTE_PX = float(np.median(SEMENTES_PX)) if SEMENTES_PX else 60.0
SEMENTE_P90 = float(np.percentile(SEMENTES_PX, 90)) if SEMENTES_PX else 90.0
LADO = float(np.median(LADOS)) if LADOS else 1600.0
px_em = lambda img: SEMENTE_PX * img / LADO
img_ideal = int(min(1600, max(640, round(ALVO_PX * LADO / SEMENTE_PX / 32) * 32)))

# decisão
if RECORTES.startswith("Sim"): USAR_RECORTES = True
elif RECORTES.startswith("Não"): USAR_RECORTES = False
else: USAR_RECORTES = (not RESOLUCAO[0].isdigit()) and px_em(1600) < 25 and SEMENTE_PX >= 12
if USAR_RECORTES:
    TILE = 960
    OV = int(min(TILE // 2, max(round(0.2 * TILE), int(np.ceil(1.5 * SEMENTE_P90)))))   # sobreposição > semente: ninguém fica só cortado
    IMG = TILE
else:
    TILE, OV = 0, 0
    IMG = int(RESOLUCAO) if RESOLUCAO[0].isdigit() else img_ideal
if MODO_TESTE:
    if USAR_RECORTES: TILE = IMG = int(os.environ.get("NB_TILE", 320)); OV = int(min(TILE // 2, max(round(0.2 * TILE), int(np.ceil(1.5 * SEMENTE_P90)))))
    else: IMG = int(os.environ.get("NB_IMG", 320))

def nota_px(v): return "🟢" if v >= 32 else "🟡" if v >= 20 else "🔴"
linhas_d = "".join(f"<tr><td style='padding:3px 10px'>Foto inteira em {r} px</td><td style='padding:3px 10px;text-align:right'>{px_em(r):.0f} px</td><td>{nota_px(px_em(r))}</td></tr>"
                   for r in (640, 960, 1280, 1600, 1920))
linhas_d += f"<tr><td style='padding:3px 10px'>Recortes na resolução original</td><td style='padding:3px 10px;text-align:right'>{SEMENTE_PX:.0f} px</td><td>{nota_px(SEMENTE_PX)}</td></tr>"
escolha = (f"<b>recortes de {TILE} px na resolução original</b> (sobreposição de {OV} px)" if USAR_RECORTES
           else f"<b>foto inteira em {IMG} px</b> — a semente fica com ~{px_em(IMG):.0f} px")
display(HTML(f"<h3>📏 Tamanho das suas sementes</h3><p>Nas fotos originais (lado maior ~{LADO:.0f} px), a semente mediana tem <b>{SEMENTE_PX:.0f} px</b>. "
             f"Depois da redução que o YOLO faz, ela fica assim:</p><table style='font-size:14px'>{linhas_d}</table>"
             f"<p>🟢 enxerga bem &nbsp; 🟡 no limite &nbsp; 🔴 pequena demais (perde sementes encostadas)</p><p>✔️ Escolha: {escolha}</p>"))
if not USAR_RECORTES and px_em(IMG) < 20:
    aviso(f"Nesta resolução a semente fica com só {px_em(IMG):.0f} px. Para mais qualidade, escolha 'Recortes' no formulário (etapa 1) e execute de novo.")

random.seed(42)
lista = pares[:]; random.shuffle(lista)
n = len(lista)
n_teste = max(1, round(n * 0.10)); n_val = max(1, round(n * 0.10))
if n - n_teste - n_val < 1: n_teste, n_val = 1, 1
grupos = {"teste": lista[:n_teste], "val": lista[n_teste:n_teste + n_val], "treino": lista[n_teste + n_val:]}
DADOS = os.path.join(TRAB, "dados")

def caixas_px(lb, Wf, Hf):
    out = []
    for l in open(lb):
        v = l.split()
        if len(v) != 5: continue
        c, cx, cy, w, h = int(v[0]), float(v[1]) * Wf, float(v[2]) * Hf, float(v[3]) * Wf, float(v[4]) * Hf
        out.append((c, cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2))
    return out

MAX_SEMENTES = max(caixas_por_img.values())
n_rec = {}
for g, itens in grupos.items():
    os.makedirs(os.path.join(DADOS, "images", g)); os.makedirs(os.path.join(DADOS, "labels", g))
    n_rec[g] = 0
    for im, lb in itens:
        if not USAR_RECORTES:
            shutil.copy(im, os.path.join(DADOS, "images", g)); shutil.copy(lb, os.path.join(DADOS, "labels", g)); n_rec[g] += 1; continue
        foto = cv2.imread(im); Hf, Wf = foto.shape[:2]; cx = caixas_px(lb, Wf, Hf)
        base = os.path.splitext(os.path.basename(im))[0]; vazios = []
        for (x, y, w, h) in tile_plan((0, 0, Wf, Hf), TILE, OV):
            lin = []
            for c, x0, y0, x1, y1 in cx:
                a0, b0, a1, b1 = max(x0, x), max(y0, y), min(x1, x + w), min(y1, y + h)
                if a1 <= a0 or b1 <= b0: continue
                if (a1 - a0) * (b1 - b0) < 0.5 * (x1 - x0) * (y1 - y0): continue   # mais da metade fora: fica para o vizinho
                lin.append(f"{c} {((a0 + a1) / 2 - x) / w:.6f} {((b0 + b1) / 2 - y) / h:.6f} {(a1 - a0) / w:.6f} {(b1 - b0) / h:.6f}")
            nome = f"{base}__{x}_{y}"
            if not lin: vazios.append((nome, x, y, w, h)); continue
            cv2.imwrite(os.path.join(DADOS, "images", g, nome + ".jpg"), foto[y:y + h, x:x + w], [cv2.IMWRITE_JPEG_QUALITY, 95])
            open(os.path.join(DADOS, "labels", g, nome + ".txt"), "w").write("\n".join(lin) + "\n")
            n_rec[g] += 1
        # alguns recortes sem semente ensinam o que é fundo (no máximo 1 a cada 6)
        random.shuffle(vazios)
        for nome, x, y, w, h in vazios[:max(1, n_rec[g] // 6)]:
            cv2.imwrite(os.path.join(DADOS, "images", g, nome + ".jpg"), foto[y:y + h, x:x + w], [cv2.IMWRITE_JPEG_QUALITY, 95])
            open(os.path.join(DADOS, "labels", g, nome + ".txt"), "w").write("")
            n_rec[g] += 1
if USAR_RECORTES:
    MAX_SEMENTES = max(1, max(sum(1 for _ in open(p)) for p in glob.glob(os.path.join(DADOS, "labels", "*", "*.txt"))))
YAML = os.path.join(DADOS, "data.yaml")
with open(YAML, "w", encoding="utf-8") as f:
    f.write(f"path: {DADOS}\ntrain: images/treino\nval: images/val\ntest: images/teste\nnames:\n")
    for i, c in enumerate(classes): f.write(f"  {i}: {json.dumps(c, ensure_ascii=False)}\n")
unid = "recortes" if USAR_RECORTES else "fotos"
print(f"📚 Treino: {len(grupos['treino'])} fotos ({n_rec['treino']} {unid})   🔧 Ajuste: {len(grupos['val'])} ({n_rec['val']} {unid})   🧪 Teste: {len(grupos['teste'])} ({n_rec['teste']} {unid})")
''')

code(r'''
#@title 5️⃣ Treinar o modelo (a parte demorada ☕) { display-mode: "form" }
from ultralytics import YOLO
import numpy as np
letra = TAMANHO.strip()[0].lower()                         # n, s, m, l, x
pref = {"YOLO26": "yolo26", "YOLO11": "yolo11", "YOLOv8": "yolov8"}[VERSAO.split()[0]]
PESOS_BASE = f"{pref}{letra}.pt"
EPOCAS = {"Teste": 20, "Normal": 100, "Caprichado": 200}[CAPRICHO.split()[0]]

# resolução (IMG) e recortes já decididos na etapa 4
if MODO_TESTE:  # teste fora do Colab: treino mínimo
    EPOCAS = int(os.environ.get("NB_EPOCAS", 2))

LOTE = -1 if TEM_GPU else 2                                 # -1 = o YOLO escolhe o máximo que cabe na GPU
DET_MAX = int(max(300, MAX_SEMENTES * 1.5))                 # fotos com centenas de sementes (padrão do YOLO é 300)
print(f"🧠 Modelo base: {PESOS_BASE}   🔁 Rodadas: até {EPOCAS}   🖼️ " + (f"Recortes de {TILE}px (resolução original)" if USAR_RECORTES else f"Resolução: {IMG}px") + f"   🔢 Máx. sementes por {'recorte' if USAR_RECORTES else 'foto'}: {DET_MAX}")

ultimo = os.path.join(PASTA, "treino", "weights", "last.pt")
if RETOMAR_TREINO_INTERROMPIDO and os.path.exists(ultimo):
    print("↩️  Retomando o treino interrompido…")
    modelo = YOLO(ultimo); resultado = modelo.train(resume=True)
else:
    if RETOMAR_TREINO_INTERROMPIDO: aviso("Não achei treino interrompido deste projeto — começando do zero.")
    modelo = YOLO(PESOS_BASE)
    resultado = modelo.train(
        data=YAML, epochs=EPOCAS, imgsz=IMG, batch=LOTE, patience=max(30, EPOCAS // 3),
        project=PASTA, name="treino", exist_ok=True,          # salva direto no Drive a cada rodada
        max_det=DET_MAX, plots=True, verbose=False,
        device=0 if TEM_GPU else "cpu", workers=2 if TEM_GPU else 0)
MELHOR = os.path.join(PASTA, "treino", "weights", "best.pt")
ok("Treino concluído")
''')

code(r'''
#@title 6️⃣ Resultado explicado (testado em fotos que o modelo nunca viu) { display-mode: "form" }
#@markdown A contagem aqui é feita **exatamente como no Seed Counter** (foto inteira ou recortes), nas fotos de teste inteiras.
import csv, html
final = YOLO(MELHOR)

def detectar(modelo, caminho, conf):
    # caixas na foto inteira: [(x0, y0, x1, y1, score, classe)]
    if USAR_RECORTES:
        return [(d["x0"], d["y0"], d["x1"], d["y1"], d["score"], d["cls"]) for d in detectar_em_recortes(modelo, caminho, TILE, OV, conf, DET_MAX)]
    r = modelo.predict(caminho, imgsz=IMG, conf=conf, max_det=DET_MAX, verbose=False)[0]
    return [tuple(map(float, b)) + (float(s), int(c)) for b, s, c in zip(r.boxes.xyxy.cpu().numpy(), r.boxes.conf.cpu().numpy(), r.boxes.cls.cpu().numpy())]

def reais(im, lb):
    Hf, Wf = cv2.imread(im).shape[:2]
    return [(x0, y0, x1, y1, c) for c, x0, y0, x1, y1 in caixas_px(lb, Wf, Hf)]

def acertos(pred, gt, limiar=0.5):
    # quantas caixas do modelo batem com uma semente anotada (cada semente vale uma vez)
    usadas, tp = set(), 0
    for p in sorted(pred, key=lambda t: -t[4]):
        melhor, mj = limiar, -1
        for j, g in enumerate(gt):
            if j in usadas or g[4] != p[5]: continue
            ix = min(p[2], g[2]) - max(p[0], g[0]); iy = min(p[3], g[3]) - max(p[1], g[1])
            if ix <= 0 or iy <= 0: continue
            I = ix * iy; u = I / ((p[2] - p[0]) * (p[3] - p[1]) + (g[2] - g[0]) * (g[3] - g[1]) - I)
            if u >= melhor: melhor, mj = u, j
        if mj >= 0: usadas.add(mj); tp += 1
    return tp

# escolhe o "nível de certeza" que mais ACERTA CAIXA A CAIXA nas fotos de ajuste (F1).
# Só olhar a contagem total engana: perder 10 e contar 10 em dobro "zera" o erro.
cand = [0.10, 0.15, 0.20, 0.25, 0.30, 0.35, 0.40, 0.45, 0.50, 0.60]
gts_val = [reais(im, lb) for im, lb in grupos["val"]]
preds_val = [detectar(final, im, min(cand)) for im, _ in grupos["val"]]   # uma passada; os níveis maiores só filtram
melhor_conf, melhor_f1, melhor_erro = 0.25, -1, 1e9
for c in cand:
    tp = fp = fn = erro = 0
    for pr, gt in zip(preds_val, gts_val):
        p_c = [t for t in pr if t[4] >= c]; a = acertos(p_c, gt)
        tp += a; fp += len(p_c) - a; fn += len(gt) - a; erro += abs(len(p_c) - len(gt))
    f1 = 2 * tp / max(1, 2 * tp + fp + fn)
    if f1 > melhor_f1 + 1e-9 or (abs(f1 - melhor_f1) <= 1e-9 and erro < melhor_erro):
        melhor_conf, melhor_f1, melhor_erro = c, f1, erro

IOU_NMS = float(getattr(final.predictor.args, "iou", 0.7) or 0.7)   # regra de sobreposição usada pelo modelo (o Seed Counter usa a mesma)
met = final.val(data=YAML, split="test", imgsz=IMG, max_det=DET_MAX, verbose=False, plots=False)
M50 = float(met.box.map50)

linhas, erros_pct, TP, FP, FN = [], [], 0, 0, 0
pasta_ex = os.path.join(PASTA, "exemplos"); os.makedirs(pasta_ex, exist_ok=True)
def desenhar(caminho, caixas, destino):
    f = cv2.imread(caminho); esp = max(2, round(max(f.shape[:2]) / 900))
    for x0, y0, x1, y1, *_ in caixas:
        cv2.rectangle(f, (int(x0), int(y0)), (int(x1), int(y1)), (60, 200, 60), esp)
        cv2.circle(f, (int((x0 + x1) / 2), int((y0 + y1) / 2)), esp * 2, (46, 29, 225), -1)
    cv2.imwrite(destino, f)
for im, lb in grupos["teste"]:
    pr, gt = detectar(final, im, melhor_conf), reais(im, lb)
    a = acertos(pr, gt); TP += a; FP += len(pr) - a; FN += len(gt) - a
    n_m, n_r = len(pr), len(gt)
    e = (n_m - n_r) / n_r * 100 if n_r else (0.0 if n_m == 0 else 100.0)
    erros_pct.append(abs(e)); linhas.append((os.path.basename(im), n_r, n_m, e))
    desenhar(im, pr, os.path.join(pasta_ex, os.path.basename(im)))
P = TP / max(1, TP + FP); R = TP / max(1, TP + FN)
erro_medio = float(np.mean(erros_pct)) if erros_pct else 0.0

def nota(x, bom, ok_):
    return "🟢 ótimo" if x >= bom else "🟡 razoável" if x >= ok_ else "🔴 fraco"
modo_txt = f"Recortes de {TILE}px na resolução original (sobreposição {OV}px)" if USAR_RECORTES else f"Foto inteira em {IMG}px"
txt = f"""
<h2>🌱 Resultado do treino — {html.escape(projeto)}</h2>
<p><b>Modelo:</b> {PESOS_BASE} &nbsp;·&nbsp; <b>Modo:</b> {modo_txt} &nbsp;·&nbsp; <b>Fotos de teste:</b> {len(grupos['teste'])} (o modelo nunca as viu)</p>
<ul style="font-size:15px;line-height:1.7">
<li><b>Encontra as sementes:</b> de cada 100 sementes reais, ele acha <b>{R*100:.0f}</b> — {nota(R, .9, .75)}</li>
<li><b>Não inventa semente:</b> de cada 100 caixas que ele marca, <b>{P*100:.0f}</b> são sementes de verdade — {nota(P, .9, .75)}</li>
<li><b>Erro médio na CONTAGEM por foto:</b> <b>{erro_medio:.1f}%</b> — {"🟢 ótimo" if erro_medio <= 3 else "🟡 razoável" if erro_medio <= 8 else "🔴 alto"}</li>
<li><b>Nota técnica (mAP50):</b> {M50:.3f} &nbsp;<span style="color:#666">(0 a 1; acima de 0,90 é muito bom para sementes{"; medida nos recortes" if USAR_RECORTES else ""})</span></li>
<li><b>Nível de certeza calibrado:</b> {melhor_conf:.2f} &nbsp;<span style="color:#666">(o que mais acertou caixa a caixa nas fotos de ajuste)</span></li>
<li><b>Tamanho da semente no treino:</b> ~{(SEMENTE_PX if USAR_RECORTES else px_em(IMG)):.0f} px</li>
</ul>
<table style="border-collapse:collapse;font-size:14px"><tr style="background:#0B0B0B;color:#FACC15">
<th style="padding:6px 10px">Foto de teste</th><th style="padding:6px 10px">Sementes reais</th><th style="padding:6px 10px">Modelo contou</th><th style="padding:6px 10px">Diferença</th></tr>
""" + "".join(f"<tr><td style='padding:4px 10px'>{html.escape(a)}</td><td style='padding:4px 10px;text-align:right'>{b}</td>"
              f"<td style='padding:4px 10px;text-align:right'>{c}</td><td style='padding:4px 10px;text-align:right'>{d:+.1f}%</td></tr>"
              for a, b, c, d in linhas) + "</table>"
dicas = []
if R < .85: dicas.append("Ele está <b>deixando passar</b> sementes: anote mais fotos parecidas com as de teste (especialmente as cheias) ou experimente o tamanho <b>M</b>.")
if R < .85 and not USAR_RECORTES and px_em(IMG) < 32: dicas.append("As sementes ficam <b>pequenas</b> nesta resolução: treine de novo com <b>Recortes</b> (etapa 1).")
if P < .85: dicas.append("Ele está <b>marcando coisas que não são semente</b>: inclua no banco fotos com sujeira, cascas e fundo vazio.")
if erro_medio > 8 and len(pares) < 30: dicas.append("Com poucas fotos o resultado varia muito. <b>Mais fotos anotadas</b> é o que mais melhora o modelo.")
if not dicas: dicas.append("Resultado bom. Para melhorar ainda mais, acrescente fotos de situações novas (outra luz, outra bandeja, outra variedade).")
txt += "<h3>💡 O que fazer agora</h3><ul style='font-size:15px'>" + "".join(f"<li>{d}</li>" for d in dicas) + "</ul>"
txt += f"<p style='color:#666'>Fotos de teste com as caixas do modelo: <code>Meu Drive/Treinos_YOLO/{html.escape(projeto)}/exemplos</code></p>"
display(HTML(txt))
open(os.path.join(PASTA, "relatorio.html"), "w", encoding="utf-8").write("<meta charset='utf-8'><body style='font-family:sans-serif;max-width:900px;margin:30px auto'>" + txt)
with open(os.path.join(PASTA, "contagens_teste.csv"), "w", newline="", encoding="utf-8-sig") as f:
    w = csv.writer(f, delimiter=";"); w.writerow(["foto", "reais", "modelo", "diferenca_%"]); w.writerows(linhas)
json.dump({"modelo_base": PESOS_BASE, "imgsz": IMG, "conf": melhor_conf, "max_det": DET_MAX, "classes": classes,
           "tile": TILE, "overlap": OV, "iou": IOU_NMS, "seed_px": round(SEMENTE_PX, 1), "seed_rel": round(SEMENTE_PX / LADO, 5),
           "precisao": P, "recall": R, "map50": M50, "erro_contagem_pct": erro_medio},
          open(os.path.join(PASTA, "config_modelo.json"), "w"), ensure_ascii=False, indent=1)
''')

code(r'''
#@title 7️⃣ Guardar o modelo (para o Seed Counter e, se marcado, para celular) { display-mode: "form" }
final_pt = os.path.join(PASTA, "modelo_sementes.pt")
shutil.copy(MELHOR, final_pt); ok("Modelo salvo: Meu Drive/Treinos_YOLO/" + projeto + "/modelo_sementes.pt")

# versão UNIVERSAL (ONNX): roda no Seed Counter (navegador) e em outros programas/máquinas.
# A configuração vai DENTRO do arquivo, nos metadados padrão do ONNX (outros programas simplesmente ignoram).
print("🧩 Gerando a versão universal (ONNX)…")
subprocess.run([sys.executable, "-m", "pip", "install", "-q", "onnx", "onnxslim"], check=False)   # não mexe no PyTorch
try:
    cam = YOLO(MELHOR).export(format="onnx", imgsz=IMG, max_det=DET_MAX, simplify=True)
    import onnx
    mo = onnx.load(cam)
    cfgm = json.load(open(os.path.join(PASTA, "config_modelo.json")))
    for k, v in (("anotador_conf", cfgm["conf"]), ("anotador_max_det", cfgm["max_det"]), ("anotador_tile", cfgm["tile"]),
                 ("anotador_overlap", cfgm["overlap"]), ("anotador_iou", cfgm["iou"]), ("anotador_seed_px", cfgm["seed_px"]), ("anotador_seed_rel", cfgm["seed_rel"])):
        e = mo.metadata_props.add(); e.key = k; e.value = str(v)
    onnx.save(mo, os.path.join(PASTA, "modelo_sementes.onnx"))
    ok("Versão universal salva: modelo_sementes.onnx — é este arquivo que você insere no Seed Counter")
except Exception as e:
    aviso(f"Não consegui gerar a versão para o Seed Counter ({str(e)[:150]}). O modelo .pt continua salvo.")
if EXPORTAR_CELULAR:
    print("📱 Gerando versão para celular (TFLite/LiteRT)… leva de 5 a 10 minutos")
    # O conversor exige outra versão do PyTorch. Para NÃO mexer no ambiente do Colab (o que quebraria a sessão),
    # ele é instalado num ambiente Python separado, usado só para esta conversão.
    VENV = "/content/ambiente_celular" if not MODO_TESTE else os.environ.get("NB_VENV_CEL", "/tmp/nb_venv_cel")
    py = os.path.join(VENV, "bin", "python")
    if not os.path.exists(py):
        subprocess.run([sys.executable, "-m", "pip", "install", "-q", "virtualenv"], check=False)
        subprocess.run([sys.executable, "-m", "virtualenv", "-q", VENV], check=False)
        subprocess.run([py, "-m", "pip", "install", "-q", "--no-cache-dir", "ultralytics", "litert-torch"], check=False)
    script = (f"import os; os.environ['YOLO_VERBOSE']='False'\n"
              f"from ultralytics import YOLO\n"
              f"p = YOLO({MELHOR!r}).export(format='tflite', imgsz={IMG})\n"
              f"print('ARQUIVO=' + str(p))\n")
    r = subprocess.run([py, "-c", script], capture_output=True, text=True) if os.path.exists(py) else None
    m = re.search(r"ARQUIVO=(.+)", r.stdout) if r else None
    alvo = m.group(1).strip() if m else None
    if alvo and os.path.isdir(alvo): alvo = next(iter(glob.glob(os.path.join(alvo, "*.tflite"))), None)
    if alvo and os.path.isfile(alvo):
        shutil.copy(alvo, os.path.join(PASTA, "modelo_sementes.tflite")); ok("Versão para celular salva: modelo_sementes.tflite")
    else:
        aviso("Não consegui gerar a versão para celular. O modelo .pt continua salvo normalmente.")
        if r: print((r.stderr or r.stdout)[-600:])
if not MODO_TESTE:
    from google.colab import files
    try: files.download(final_pt)
    except Exception: pass
print("\n🎉 Pronto! Tudo está em: Meu Drive/Treinos_YOLO/" + projeto)
''')

md(r"""
---
## 🔢 Extra: contar sementes em fotos novas
Execute a célula abaixo **quando quiser usar o modelo**: ela pede as fotos e devolve a contagem de cada uma
(e salva as fotos marcadas e uma planilha no Drive). Usa o **nível de certeza calibrado** no relatório.
""")

code(r'''
#@title 8️⃣ Contar sementes em fotos novas { display-mode: "form" }
cfg = json.load(open(os.path.join(PASTA, "config_modelo.json")))
mod = YOLO(os.path.join(PASTA, "modelo_sementes.pt"))
if MODO_TESTE:
    novas = [im for im, _ in grupos["teste"]]
else:
    from google.colab import files
    print("👉 Escolha uma ou mais fotos para contar:")
    up = files.upload(); novas = []
    os.makedirs("/content/novas", exist_ok=True)
    for nome, dados in up.items():
        p = os.path.join("/content/novas", nome); open(p, "wb").write(dados); novas.append(p)
saida = os.path.join(PASTA, "contagens", datetime.datetime.now().strftime("%Y-%m-%d_%H%M")); os.makedirs(saida, exist_ok=True)
res = []
USAR_RECORTES, TILE, OV, IMG, DET_MAX = bool(cfg.get("tile")), cfg.get("tile", 0), cfg.get("overlap", 0), cfg["imgsz"], cfg["max_det"]
for p in novas:
    cx = detectar(mod, p, cfg["conf"])          # mesmo jeito do relatório e do Seed Counter
    desenhar(p, cx, os.path.join(saida, os.path.basename(p))); res.append((os.path.basename(p), len(cx)))
    print(f"   {os.path.basename(p)}: {len(cx)} sementes")
with open(os.path.join(saida, "contagem.csv"), "w", newline="", encoding="utf-8-sig") as f:
    w = csv.writer(f, delimiter=";"); w.writerow(["foto", "sementes"]); w.writerows(res)
ok(f"Fotos marcadas e planilha salvas em: {saida.replace(DRIVE, 'Meu Drive')}")
''')

nb.cells = C
import os
nbf.write(nb, os.path.join(os.path.dirname(os.path.abspath(__file__)), "treinar_yolo_sementes.ipynb"))
print("ok", len(C), "células")
