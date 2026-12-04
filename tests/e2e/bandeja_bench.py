# Fotos esparsas (bandeja): cada semente deve ter UMA caixa justa. Mede contagem e "inchaço" das caixas.
import json, subprocess, cv2, sys
img=cv2.imread('/tmp/e2e/bandeja.jpg'); gt=json.load(open('/tmp/e2e/bandeja_gt.json'))
h,w=img.shape[:2]; f=min(1,1600/max(w,h)); s=cv2.resize(img,(round(w*f),round(h*f)),interpolation=cv2.INTER_AREA)
cv2.cvtColor(s,cv2.COLOR_BGR2RGB).tofile('/tmp/bench/img.rgb')
r=json.loads(subprocess.check_output(['node','/tmp/bench/run.js','/tmp/bench/img.rgb',str(s.shape[1]),str(s.shape[0]),'{"sens":0.39}']))
B=[[v/f for v in b[:4]] for b in r['boxes']]
def iou(a,b):
    ix=max(0,min(a[2],b[2])-max(a[0],b[0])); iy=max(0,min(a[3],b[3])-max(a[1],b[1])); i=ix*iy
    return i/((a[2]-a[0])*(a[3]-a[1])+(b[2]-b[0])*(b[3]-b[1])-i)
good=sum(1 for g in gt if any(iou(g,b)>=0.6 for b in B))
infl=sorted(((b[2]-b[0])*(b[3]-b[1]))/max(1,max(((g[2]-g[0])*(g[3]-g[1]) for g in gt if iou(g,b)>0), default=1)) for b in B)
print(f"sementes {len(gt)} caixas {len(B)} certas(IoU>=0.6) {good} inchaço_mediano {infl[len(infl)//2]:.2f} otsu {r['otsu']}")
for b in B: cv2.rectangle(img,(int(b[0]),int(b[1])),(int(b[2]),int(b[3])),(0,120,255),3)
cv2.imwrite('/tmp/e2e/bandeja_out.jpg',cv2.resize(img,(800,1000)))
ok = len(B)==len(gt) and good>=len(gt)-1
sys.exit(0 if ok else 1)
