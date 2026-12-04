import sys, json, subprocess, cv2, numpy as np
img=cv2.imread(sys.argv[1]); out=sys.argv[2]; opts=sys.argv[3] if len(sys.argv)>3 else '{}'
h,w=img.shape[:2]; f=min(1,1600/max(w,h)); s=cv2.resize(img,(round(w*f),round(h*f)),interpolation=cv2.INTER_AREA)
sh,sw=s.shape[:2]; cv2.cvtColor(s,cv2.COLOR_BGR2RGB).tofile('/tmp/bench/img.rgb')
r=json.loads(subprocess.check_output(['node','/tmp/bench/run.js','/tmp/bench/img.rgb',str(sw),str(sh),opts]))
col={'ok':(60,170,40),'grupo':(20,110,240),'revisar':(0,200,230)}
for x0,y0,x1,y1,st in r['boxes']: cv2.rectangle(s,(int(x0),int(y0)),(int(x1),int(y1)),col.get(st,(255,0,0)),2)
cv2.putText(s,f"n={r['n']} otsu={r['otsu']} {opts}",(10,25),cv2.FONT_HERSHEY_SIMPLEX,0.7,(0,0,255),2)
cv2.imwrite(out,s); print('n',r['n'],'otsu',r['otsu'])
