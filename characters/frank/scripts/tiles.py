from PIL import Image
r=Image.open('in/ref.png').convert('RGB')
T={'hair':(700,300,790,370),'skin':(800,660,850,700),'jacket':(700,1310,760,1370),'sweater':(850,1300,910,1360),
 'jeans':(700,1650,800,1750),'cuff':(700,1942,780,1962),'shoe':(762,2040,790,2060),'sole':(680,2120,760,2140),'lace':(712,2052,728,2060)}
sheet=Image.new('RGB',(9*130,130),(255,255,255))
for i,(k,b) in enumerate(T.items()):
    sheet.paste(r.crop(b).resize((120,120)),(i*130,0))
sheet.save('out/tiles.png')
