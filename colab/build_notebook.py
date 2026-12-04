# Gera colab/treinar_yolo_sementes.ipynb (notebook para leigos: formulário + "Executar tudo").
import nbformat as nbf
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

### Resolução
- **Automática** ⭐: o caderno mede o tamanho das sementes nas suas fotos e escolhe. **Deixe assim.**
- Sementes **pequenas na foto** (bandeja cheia, foto de longe) precisam de resolução **maior** (1280–1600); isso deixa o treino mais lento.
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
RESOLUCAO = "Automática (recomendado)" #@param ["Automática (recomendado)", "640", "960", "1280", "1600"]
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
for k in ["VERSAO", "TAMANHO", "CAPRICHO", "RESOLUCAO", "ORIGEM_DO_ZIP", "NOME_DO_PROJETO", "EXPORTAR_CELULAR"]:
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
''')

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

pares, sem_rotulo, caixas_total, caixas_por_img, tamanhos = [], [], 0, {}, []
for im in imagens:
    base = os.path.splitext(os.path.basename(im))[0]
    lb = os.path.join(raiz, "labels", base + ".txt")
    if not os.path.exists(lb): sem_rotulo.append(os.path.basename(im)); continue
    linhas = [l.split() for l in open(lb) if l.strip()]
    for l in linhas:
        if len(l) == 5: tamanhos.append(min(float(l[3]), float(l[4])))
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
#@title 4️⃣ Separar fotos para treinar, ajustar e testar { display-mode: "form" }
#@markdown O caderno separa **80%** das fotos para o modelo estudar, **10%** para ajustar durante o treino
#@markdown e **10%** que ele **nunca vê** — é com elas que o relatório mede o acerto de verdade.
random.seed(42)
lista = pares[:]; random.shuffle(lista)
n = len(lista)
n_teste = max(1, round(n * 0.10)); n_val = max(1, round(n * 0.10))
if n - n_teste - n_val < 1: n_teste, n_val = 1, 1
grupos = {"teste": lista[:n_teste], "val": lista[n_teste:n_teste + n_val], "treino": lista[n_teste + n_val:]}
DADOS = os.path.join(TRAB, "dados")
for g, itens in grupos.items():
    os.makedirs(os.path.join(DADOS, "images", g)); os.makedirs(os.path.join(DADOS, "labels", g))
    for im, lb in itens:
        shutil.copy(im, os.path.join(DADOS, "images", g)); shutil.copy(lb, os.path.join(DADOS, "labels", g))
YAML = os.path.join(DADOS, "data.yaml")
with open(YAML, "w", encoding="utf-8") as f:
    f.write(f"path: {DADOS}\ntrain: images/treino\nval: images/val\ntest: images/teste\nnames:\n")
    for i, c in enumerate(classes): f.write(f"  {i}: {json.dumps(c, ensure_ascii=False)}\n")
print(f"📚 Treino: {len(grupos['treino'])} fotos   🔧 Ajuste: {len(grupos['val'])}   🧪 Teste: {len(grupos['teste'])}")
MAX_SEMENTES = max(caixas_por_img.values())
''')

code(r'''
#@title 5️⃣ Treinar o modelo (a parte demorada ☕) { display-mode: "form" }
from ultralytics import YOLO
import numpy as np
letra = TAMANHO.strip()[0].lower()                         # n, s, m, l, x
pref = {"YOLO26": "yolo26", "YOLO11": "yolo11", "YOLOv8": "yolov8"}[VERSAO.split()[0]]
PESOS_BASE = f"{pref}{letra}.pt"
EPOCAS = {"Teste": 20, "Normal": 100, "Caprichado": 200}[CAPRICHO.split()[0]]

# resolução automática: a semente mediana deve ficar com ~28 px no treino
if RESOLUCAO.startswith("Auto"):
    lado_rel = float(np.median(tamanhos)) if tamanhos else 0.05
    IMG = int(min(1600, max(640, round(28 / max(lado_rel, 1e-3) / 32) * 32)))
else:
    IMG = int(RESOLUCAO)
if MODO_TESTE:  # teste fora do Colab: treino mínimo
    EPOCAS, IMG = int(os.environ.get("NB_EPOCAS", 2)), int(os.environ.get("NB_IMG", 320))

LOTE = -1 if TEM_GPU else 2                                 # -1 = o YOLO escolhe o máximo que cabe na GPU
DET_MAX = int(max(300, MAX_SEMENTES * 1.5))                 # fotos com centenas de sementes (padrão do YOLO é 300)
print(f"🧠 Modelo base: {PESOS_BASE}   🔁 Rodadas: até {EPOCAS}   🖼️ Resolução: {IMG}px   🔢 Máx. sementes por foto: {DET_MAX}")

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
import csv, html
from IPython.display import display, HTML
final = YOLO(MELHOR)

def contar(modelo, caminho, conf):
    r = modelo.predict(caminho, imgsz=IMG, conf=conf, max_det=DET_MAX, verbose=False)[0]
    return len(r.boxes)

def real(lb): return sum(1 for l in open(lb) if l.strip())

# escolhe o "nível de certeza" que mais acerta a CONTAGEM nas fotos de ajuste
melhor_conf, melhor_erro = 0.25, 1e9
for c in [0.01, 0.03, 0.05, 0.10, 0.15, 0.20, 0.25, 0.30, 0.35, 0.40, 0.50, 0.60]:
    erro = sum(abs(contar(final, im, c) - real(lb)) for im, lb in grupos["val"])
    if erro < melhor_erro: melhor_conf, melhor_erro = c, erro

met = final.val(data=YAML, split="test", imgsz=IMG, max_det=DET_MAX, verbose=False, plots=False)
P, R, M50 = float(met.box.mp), float(met.box.mr), float(met.box.map50)

linhas, erros_pct = [], []
pasta_ex = os.path.join(PASTA, "exemplos"); os.makedirs(pasta_ex, exist_ok=True)
for im, lb in grupos["teste"]:
    r = final.predict(im, imgsz=IMG, conf=melhor_conf, max_det=DET_MAX, verbose=False)[0]
    n_m, n_r = len(r.boxes), real(lb)
    e = (n_m - n_r) / n_r * 100 if n_r else (0.0 if n_m == 0 else 100.0)
    erros_pct.append(abs(e)); linhas.append((os.path.basename(im), n_r, n_m, e))
    r.save(filename=os.path.join(pasta_ex, os.path.basename(im)))
erro_medio = float(np.mean(erros_pct)) if erros_pct else 0.0

def nota(x, bom, ok_):
    return "🟢 ótimo" if x >= bom else "🟡 razoável" if x >= ok_ else "🔴 fraco"
txt = f"""
<h2>🌱 Resultado do treino — {html.escape(projeto)}</h2>
<p><b>Modelo:</b> {PESOS_BASE} &nbsp;·&nbsp; <b>Resolução:</b> {IMG}px &nbsp;·&nbsp; <b>Fotos de teste:</b> {len(grupos['teste'])} (o modelo nunca as viu)</p>
<ul style="font-size:15px;line-height:1.7">
<li><b>Encontra as sementes:</b> de cada 100 sementes reais, ele acha <b>{R*100:.0f}</b> — {nota(R, .9, .75)}</li>
<li><b>Não inventa semente:</b> de cada 100 caixas que ele marca, <b>{P*100:.0f}</b> são sementes de verdade — {nota(P, .9, .75)}</li>
<li><b>Erro médio na CONTAGEM por foto:</b> <b>{erro_medio:.1f}%</b> — {"🟢 ótimo" if erro_medio <= 3 else "🟡 razoável" if erro_medio <= 8 else "🔴 alto"}</li>
<li><b>Nota técnica (mAP50):</b> {M50:.3f} &nbsp;<span style="color:#666">(0 a 1; acima de 0,90 é muito bom para sementes)</span></li>
<li><b>Nível de certeza calibrado:</b> {melhor_conf:.2f} &nbsp;<span style="color:#666">(o caderno testou vários e escolheu o que mais acerta a contagem)</span></li>
</ul>
<table style="border-collapse:collapse;font-size:14px"><tr style="background:#0A2540;color:#fff">
<th style="padding:6px 10px">Foto de teste</th><th style="padding:6px 10px">Sementes reais</th><th style="padding:6px 10px">Modelo contou</th><th style="padding:6px 10px">Diferença</th></tr>
""" + "".join(f"<tr><td style='padding:4px 10px'>{html.escape(a)}</td><td style='padding:4px 10px;text-align:right'>{b}</td>"
              f"<td style='padding:4px 10px;text-align:right'>{c}</td><td style='padding:4px 10px;text-align:right'>{d:+.1f}%</td></tr>"
              for a, b, c, d in linhas) + "</table>"
dicas = []
if R < .85: dicas.append("Ele está <b>deixando passar</b> sementes: anote mais fotos parecidas com as de teste (especialmente as cheias) ou experimente o tamanho <b>M</b>.")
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
    for k, v in (("anotador_conf", cfgm["conf"]), ("anotador_max_det", cfgm["max_det"])):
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
for p in novas:
    r = mod.predict(p, imgsz=cfg["imgsz"], conf=cfg["conf"], max_det=cfg["max_det"], verbose=False)[0]
    r.save(filename=os.path.join(saida, os.path.basename(p))); res.append((os.path.basename(p), len(r.boxes)))
    print(f"   {os.path.basename(p)}: {len(r.boxes)} sementes")
with open(os.path.join(saida, "contagem.csv"), "w", newline="", encoding="utf-8-sig") as f:
    w = csv.writer(f, delimiter=";"); w.writerow(["foto", "sementes"]); w.writerows(res)
ok(f"Fotos marcadas e planilha salvas em: {saida.replace(DRIVE, 'Meu Drive')}")
''')

nb.cells = C
nbf.write(nb, "/home/claude/anotador/colab/treinar_yolo_sementes.ipynb")
print("ok", len(C), "células")
