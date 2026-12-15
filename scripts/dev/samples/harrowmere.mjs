// Prøvehistorie: egen eventyrfortelling om fyrvokteren Vael og vrakherren Brannoc (dyrefigurer, rustning, lang kamp).
const L=(who,text,mood='neutral')=>({who,text,mood});
const S=(lines,cast,mood,action,o={})=>({lines,onScreenText:'',stage:{place:'lighthouse',time:'auto',cast,mood,action,wear:null,moves:o.moves||null,win:o.win||null,show:o.show||[]},hold:o.hold});
export const raw={title:'The Last Light of Harrowmere',thumbnailText:'THE LAST LIGHT',description:'d',tags:['story'],
cast:[{id:'vael',name:'Vael',species:'wolf',outfit:'armor',color:'navy',hat:'none',costume:'keeper'},{id:'brannoc',name:'Brannoc',species:'bear',outfit:'armor',color:'teal',hat:'none',costume:'wrecker'}],
scenes:[
S([L('narrator','For three hundred years, the light of Harrowmere had never gone out. Tonight, someone climbed the stairs to end it.')],['vael','brannoc'],'determined','explain'),
S([L('vael',"That's far enough, Brannoc.",'determined'),L('brannoc','One night without your light, Vael. One night. And the rocks took my ship.','sad')],['vael','brannoc'],'determined','explain'),
S([L('vael','I was alone up here. I tried to keep it burning.','sad'),L('brannoc','Then let it go dark. For everyone.','angry')],['vael','brannoc'],'sad','explain'),
S([L('narrator','He swung the anchor of his own drowned ship.')],['vael','brannoc'],'angry','fight',{moves:['slash','smash','sweep'],win:'brannoc',hold:2.6}),
S([L('brannoc','You left us in the dark!','angry'),L('vael','Then help me keep it lit!','determined')],['vael','brannoc'],'angry','fight',{moves:['duck','lock'],win:'brannoc',hold:2.6}),
S([L('narrator','One last charge. One breath.')],['vael','brannoc'],'determined','fight',{moves:['charge'],win:'vael',hold:4.2}),
S([L('brannoc','Go on. Finish it.','sad'),L('vael',"No. There's a ship out there, Brannoc. Help me turn the light.",'determined'),L('brannoc','Together, then.','happy')],['vael','brannoc'],'sad','explain'),
S([L('narrator','From that night on, two keepers tended the light. And the sea never took another ship.')],['vael','brannoc'],'happy','cheer'),
]};
export const voices = ['k:emma', 'k:warlord'];
export const setup = { categoryId: 'story', storytelling: 'story', voice: { id: 'k:george', rate: -4, pitch: 0 } };
