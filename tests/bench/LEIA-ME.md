# Medidor de caixas em montes densos

`montar.py` recorta grãos isolados das fotos esparsas reais (tests/fixtures/milho/real, não publicadas) e monta
montes densos (encostados e levemente sobrepostos) com o gabarito EXATO de cada grão. `avaliar.js` roda o motor
do app e mede contagem, F1 e IoU das caixas. Use antes e depois de mexer na separação de sementes.

    python3 tests/bench/montar.py      # gera /tmp/bench/*.rgba + gabaritos
    node tests/bench/avaliar.js ROTULO

Referência (v1.3.2): F1 90,0% · IoU médio 0,871 · caixas justas (IoU ≥ 0,75) 83,6% · contagem +5,2%.
Antes do refino por monte (v1.3.1): IoU médio 0,860 · caixas justas 80,7%.
