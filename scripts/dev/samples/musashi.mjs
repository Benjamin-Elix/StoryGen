// Prøvehistorie: Musashi mot Kojirō (ekte personer, høyder, to sverd, båt, duell, sorg). Full regi per scene.
const L=(who,text,mood='neutral')=>({who,text,mood}); const N=(t,m)=>L('narrator',t,m);
const S=(lines,cast,mood,action,o={})=>({lines,onScreenText:'',stage:{place:o.place||'island',time:'auto',cast,mood,action,wear:o.wear||[],drop:o.drop||null,views:o.views||null,moves:o.moves||null,win:o.win||null,face:o.face||null,measure:o.measure||null,show:(o.show||[]).map(x=>({thing:x,word:'',effect:null,label:null}))},hold:o.hold});
const M='musashi',K='kojiro',B='boatman';
const sheathed={wear:['backsword'],drop:['nodachi']},after={drop:['headband']};
const belted={wear:['daisho'],drop:['oarsword']};
export const raw={title:'The Duel on the Island: Musashi vs. Kojiro',thumbnailText:'ONE STRIKE',description:'d',tags:['history','samurai'],
cast:[{id:M,name:'Musashi',species:'man',outfit:'robe',color:'navy',hat:'none',costume:'ronin',height:180,build:'strong'},{id:K,name:'Kojiro',species:'man',outfit:'robe',color:'red',hat:'none',costume:'swordsman',height:160,build:'slim'},{id:B,name:'Boatman',species:'man',outfit:'robe',color:'brown',hat:'none',costume:'boatman',height:157}],
scenes:[
S([N('Spring, sixteen twelve. A tiny island in a narrow Japanese strait.'),N('The witnesses have taken their places.'),N('And one man is already here, watching the water.')],[K],'determined','explain',{...sheathed,views:[0,0,7,4,8],face:'away'}),
S([N('Sasaki Kojiro. Sword master to the lord of Kokura.'),N('They said he was fast enough to cut a swallow out of the air.')],[K],'determined','explain',{...sheathed,views:['low','profile','close']}),
S([N('Like this.')],[K],'determined','fight',{moves:['swallow'],hold:2.6}),
S([N('But what people really talked about was his sword. Look at the length of it.')],[K],'determined','fight',{moves:['show'],hold:1.6}),
S([N('An ordinary blade was about seventy centimetres. His was around ninety.')],[K],'determined','explain',{views:['thing'],show:['swordpair']}),
S([N('People called it the Drying Pole. Yes, the pole you hang your laundry on.')],[B],'neutral','explain',{place:'fishing',views:[1]}),
S([N('It sounds like a joke. But that extra reach meant he could cut you before you could touch him.')],[K],'angry','explain',{views:['blade','low','close']}),
S([L(K,'The sun is already high. Where is he?','angry'),N('Nobody had an answer.')],[K],'angry','explain',{...sheathed,views:[4]}),
S([N('Out on the strait, Miyamoto Musashi was in no hurry at all.'),N('He was not yet thirty. By his own count, he had fought more than sixty duels, and never lost one.')],[M,B],'determined','explain',{place:'rowboat',drop:['oarsword'],views:[0,0,'close','close','profile','group']}),
S([N('He was also enormous. Accounts describe him as close to six feet tall, when most men stood under five foot three.')],[M,B],'determined','explain',{place:'fishing',wear:['daisho'],drop:['oarsword','scull'],views:['all'],measure:{[M]:'about 180 cm',[B]:'under 160 cm'}}),
S([N('And he became famous for something very few could do. He fought with two swords at once.')],[M],'determined','fight',{place:'fishing',wear:['katana'],drop:['oarsword'],moves:['twin'],hold:0.8}),
S([L(B,'They say you fight with two swords, sir. Will you use both today?','neutral'),L(M,'No. Neither of them.','determined'),L(B,'Neither? Against the Drying Pole?','surprised'),L(M,'He would cut me before I got close. I need something longer.','thinking')],[M,B],'determined','explain',{place:'rowboat',drop:['oarsword']}),
S([N('So, the story goes, he left both swords in the boat, picked up a spare oar, and began to carve.')],[M,B],'determined','explain',{place:'rowboat',views:['hands',2,'close','hands']}),
S([L(B,'That is my good oar.','sad'),L(M,'It was.','smug')],[M,B],'neutral','explain',{place:'rowboat'}),
S([N('A wooden sword said to be his own later copy still survives. One hundred and twenty seven centimetres. Just longer than the Drying Pole.')],[M],'determined','explain',{place:'fishing',views:['thing','thing','thing','full'],show:['oarpair']}),
S([N('Hours after the agreed time, his boat finally touched the sand.')],[M,K],'determined','explain',{...sheathed,views:[9,'all']}),
S([L(K,"Hours, Musashi! You kept me waiting for hours.",'angry'),L(M,'The tide does not take orders from me.','determined'),L(K,'And where are your swords? You bring me a piece of a boat?','angry'),L(M,'It is long enough.','smug')],[M,K],'angry','explain',{...sheathed}),
S([N('Kojiro drew the long blade, and threw its scabbard into the sea.')],[M,K],'angry','explain',{views:[2]}),
S([N('Then nobody spoke.')],[M,K],'determined','fight',{moves:['stare'],win:M,hold:3.4}),
S([N('One breath.')],[M,K],'determined','fight',{moves:['feint','onestrike'],win:M,hold:7.8}),
S([N("Musashi's headband lay in the sand, cut in two. The long sword had missed his skin by a hair."),L(M,'That was close.','sad')],[M],'sad','explain',{...after,views:['low','close']}),
S([N('That is the legend. But the story that he came late was written down more than a century after both men were dead.')],[M],'neutral','explain',{...after,views:[3]}),
S([N("A much older source is a stone monument, raised by Musashi's own adopted son. It says both men arrived at the same time.")],[M],'neutral','explain',{...after,views:[6,'profile']}),
S([N("And one old family record tells a darker story. Kojiro was only knocked out. He woke up. And Musashi's students, who had been hiding on the island, killed him.")],[M],'sad','explain',{...after,views:[9,4,5,5]}),
S([N('Which one is true? Nobody knows for certain. But the island got a new name. Ganryu Island, after the name Kojiro fought under.')],[M],'neutral','explain',{...after,views:['back','back',0]}),
S([N('Musashi won the duel. The loser got the island.')],[M],'sad','explain',{...after,views:['close','full'],hold:1.5}),
]};
export const voices = ['k:onyx', 'k:hero', 'k:grandpa'];
export const setup = { categoryId: 'history', storytelling: 'story', voice: { id: 'k:george', rate: -2, pitch: 0 } };
