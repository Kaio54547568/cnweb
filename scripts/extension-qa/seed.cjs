// Deliberately refuses non-loopback or non-test DBs. Run only on a fresh disposable development database.
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const { randomUUID } = require('node:crypto');
const { PrismaClient } = createRequire(resolve(__dirname, '../../apps/api/package.json'))('@prisma/client');
const url = new URL(process.env.DATABASE_URL);
if (!['localhost','127.0.0.1'].includes(url.hostname) || url.pathname !== '/kotoba_extension_qa') {
  throw new Error('Expected a new, disposable localhost database named kotoba_extension_qa');
}
const db = new PrismaClient();
async function seed() {
  if (await db.episode.count() || await db.dictionaryEntry.count()) throw new Error('Fixture seeding requires an empty test DB.');
  for (const [youtubeId,visibility,approved] of [
    ['K0t0baQA001','SAMPLE',true], ['K0t0baMEM01','MEMBER',true], ['K0t0baNO001','SAMPLE',false],
  ]) {
    const episode = await db.episode.create({data:{youtubeId,title:'Bài nghe thử: 猫です。',visibility,startSeconds:5,endSeconds:10}});
    const episodeId = episode.id;
    const rev = await db.subtitleRevision.create({data:{episodeId,requestId:randomUUID(),approvedAt:approved ? new Date() : null}});
    const cue = await db.subtitleCue.create({data:{episodeId,id:randomUUID()}});
    await db.subtitleLine.create({data:{episodeId,revisionId:rev.id,cueId:cue.id,ordinal:0,startMs:200,endMs:1100,text:'猫です。',translationVi:'Đây là mèo.',tokens:{words:[
      {surface:'猫',lemma:'猫',reading:'ねこ',ruby:[['猫','ねこ']]},{surface:'です。',lemma:null,reading:null,ruby:[['です。',null]]}
    ]}}});
    // Draft must stay invisible even if a legacy row has a stale published pointer.
    await db.episode.update({where:{id:episodeId},data:{publishedId:rev.id}});
  }
  await db.dictionaryEntry.create({data:{id:'jmdict:900001',headword:'猫',readings:['ねこ'],glosses:[{lang:'en',text:'cat'}],partsOfSpeech:['noun'],
    terms:{create:{term:'猫'}},vietnamese:{create:{meaningVi:'mèo',source:'QA synthetic'}}}});
}
seed().finally(()=>db.$disconnect()).catch(e=>{console.error(e.message);process.exitCode=1;});
