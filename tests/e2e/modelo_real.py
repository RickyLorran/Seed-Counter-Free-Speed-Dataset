# Modelo de sementes treinado pelo caderno: contagem no navegador deve bater com a do Python (±3%).
import subprocess, sys
F='/home/claude/seedcounter/tests/fixtures'
casos=[(F+'/bandeja_rec1.jpg',141),(F+'/IMG_5724.jpg',7)]
ok=True
for foto,ref in casos:
    tol=max(1,round(ref*0.03))
    r=subprocess.run([sys.executable,'/home/claude/seedcounter/tests/e2e/modelo_navegador.py',F+'/modelo/modelo_sementes_meta.onnx','-',foto,str(ref),str(tol)],capture_output=True,text=True)   # só o .onnx
    print(r.stdout.strip().splitlines()[-1]); ok&=r.returncode==0
sys.exit(0 if ok else 1)
