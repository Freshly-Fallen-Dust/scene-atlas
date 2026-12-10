const base = {
  ambient:{skyColor:'#ffffff',groundColor:'#050505',groundAlpha:255,intensity:0.85},
  
  directional:{color:'#ffffff',illuminance:20000,azimuth:135,elevation:48},
  shadows:{enabled:true,type:'ShadowMap',pcf:'SOFT_4X',bias:0.00001,normalBias:0.00001,saturation:1,distance:150,resolution:1024,planeHeight:0.05,color:'#0a0a0a',alpha:120,direction:[0,1,0],offset:0}
};
function preset(id,title,description,swatch,changes={}){
  const values=structuredClone(base);
  for(const [group,fields] of Object.entries(changes)) Object.assign(values[group],fields);
  return {id,title,description,swatch,values};
}
export const presets=[
  preset('basic','基本光照','中性日光','linear-gradient(145deg,#d8d8d8,#717171)'),
  preset('contrast','暗调重阴影','低环境光 · 强主光','linear-gradient(145deg,#707a89,#252936)',{
    ambient:{skyColor:'#969696',groundColor:'#757575',groundAlpha:255,intensity:1.05},
    directional:{illuminance:50000},shadows:{color:'#323232',alpha:255}
  }),
  preset('warm','暖调','暖色主光 · 蓝天补光','linear-gradient(145deg,#f6cc7b,#b26c4f)',{
    ambient:{skyColor:'#6fa0d3',groundColor:'#898078',intensity:1.08},
    directional:{color:'#fff0f0',illuminance:60000},shadows:{color:'#88591f',alpha:100}
  }),
  preset('night','夜晚','蓝色月光 · 暗街景','linear-gradient(145deg,#455e9f,#171c38)',{
    ambient:{skyColor:'#94a9e0',groundColor:'#56617f',intensity:0.58},
    
    directional:{color:'#adc5ff',illuminance:6000,azimuth:110,elevation:32},
    shadows:{color:'#13182a',alpha:175}
  }),
  preset('overcast','阴天漫光','浅灰天空 · 柔和低反差','linear-gradient(145deg,#d7dbda,#798887)',{
    ambient:{skyColor:'#ededed',groundColor:'#969b99',intensity:1.5},
    
    directional:{color:'#f1f4ff',illuminance:8500,azimuth:115,elevation:66},
    shadows:{saturation:0.42}
  }),
  preset('sunset','低角度夕阳','橙色侧光 · 拉长投影','linear-gradient(145deg,#eca16d,#835c75)',{
    ambient:{skyColor:'#b3b9ea',groundColor:'#7b6375',intensity:1.05},
    
    directional:{color:'#ffb479',illuminance:34000,azimuth:62,elevation:18},
    shadows:{saturation:0.88}
  }),
  preset('snow','雪地晴光','冷色补光 · 明亮反射','linear-gradient(145deg,#edf6fb,#7f9fbf)',{
    ambient:{skyColor:'#d3e8ff',groundColor:'#d0deef',intensity:1.35},
    
    directional:{color:'#fff5e8',illuminance:25000,azimuth:125,elevation:52},
    shadows:{saturation:0.72}
  }),
  preset('arena','室内竞技','冷色补光 · 高位聚焦','linear-gradient(145deg,#8e99d1,#28263e)',{
    ambient:{skyColor:'#b0bce8',groundColor:'#45465d',intensity:0.72},
    
    directional:{color:'#fff4dd',illuminance:30000,azimuth:45,elevation:76},
    shadows:{saturation:0.92,pcf:'SOFT_2X'}
  })
];
// Art-directed viewport colors, kept out of the game preset export.
export const viewportColors={
  basic:'#a5a5a5',contrast:'#484e60',warm:'#c7ae85',night:'#1f294b',
  overcast:'#aeb4b3',sunset:'#ab857d',snow:'#b7c7d4',arena:'#39384a'
};
export const groups=[
  ['ambient','环境光',[
    ['skyColor','天空颜色','color'],['groundColor','地面反射色','color'],['intensity','环境光系数','number',0,3,0.01]]],
  ['directional','平行光',[
    ['color','光源颜色','color'],['illuminance','光源强度（lx）','number',0,100000,100],['azimuth','方位角（°）','number',0,360,1],['elevation','仰角（°）','number',1,90,1]]],
  ['shadows','阴影',[
    ['enabled','启用阴影','bool'],['type','阴影类型','select',['ShadowMap','Planar']],['pcf','PCF','select',['HARD','SOFT','SOFT_2X','SOFT_4X']],['bias','深度偏移','number',0,0.01,0.00001],['normalBias','法线偏移','number',0,0.1,0.00001],['saturation','阴影饱和度','number',0,1,0.01],['distance','有效距离','number',1,200,1],['resolution','阴影分辨率','select',[256,512,1024,2048]],['planeHeight','平面高度','number',0,1,0.01],['color','平面阴影颜色','color'],['alpha','平面阴影透明度','number',0,255,1],['direction','平面投影方向','vector'],['offset','平面偏移','number',-1,1,0.01]]]
];
