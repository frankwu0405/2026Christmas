# usage: look.sh tex tag
python -I scripts/apply_tex.py -- out/her_anim.blend $1 out/her_tex.blend >/dev/null 2>&1
python -I scripts/rv.py -- out/her_tex.blend out/t_$2 front,3q,side,back,3qb 1.08 0.5 520 TEXTURE >/dev/null 2>&1
python -I scripts/rv.py -- out/her_tex.blend out/th_$2 front,3q,left,back 0.4 0.78 520 TEXTURE >/dev/null 2>&1
python3 -I scripts/grid.py out/look_$2.png 5 out/t_$2_front.png out/t_$2_3q.png out/t_$2_side.png out/t_$2_back.png out/t_$2_3qb.png
python3 -I scripts/grid.py out/lookh_$2.png 4 out/th_$2_front.png out/th_$2_3q.png out/th_$2_left.png out/th_$2_back.png
