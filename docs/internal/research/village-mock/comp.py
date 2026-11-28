# list connected opaque components (8-conn) in a region: python comp.py file x y w h [minsize]
import sys
from PIL import Image
f,x0,y0,w,h=sys.argv[1],*map(int,sys.argv[2:6]); mn=int(sys.argv[6]) if len(sys.argv)>6 else 3
im=Image.open(f).convert('RGBA').crop((x0,y0,x0+w,y0+h)); px=im.load()
seen=[[False]*w for _ in range(h)]; out=[]
for y in range(h):
  for x in range(w):
    if seen[y][x] or px[x,y][3]==0: continue
    st=[(x,y)]; seen[y][x]=True; a=b=x; c=d=y; n=0
    while st:
      cx,cy=st.pop(); n+=1; a=min(a,cx); b=max(b,cx); c=min(c,cy); d=max(d,cy)
      for dx in(-1,0,1):
        for dy in(-1,0,1):
          nx,ny=cx+dx,cy+dy
          if 0<=nx<w and 0<=ny<h and not seen[ny][nx] and px[nx,ny][3]>0: seen[ny][nx]=True; st.append((nx,ny))
    if n>=mn: out.append((a+x0,c+y0,b-a+1,d-c+1,n))
for o in sorted(out,key=lambda o:(o[1]//16,o[0])): print("x=%d y=%d w=%d h=%d n=%d"%o)
