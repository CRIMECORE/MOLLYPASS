"use strict";
const { randomInt } = require("node:crypto");
const secureRandom = () => randomInt(0, 2 ** 32) / (2 ** 32);
const base = {hp:100, damage:10, dodgeChance:0, critChance:0, lifestealPercent:0, doubleStrikeChance:0, stunChance:0};
const ENEMIES=[{"name":"Skeleton","chance":34,"hpMin":10,"hpMax":45,"damageMin":5,"damageMax":15,"xpReward":10,"id":"skeleton","alt":"Skeleton with an iron sword","intro":"The skeleton raises its iron sword.","color":"#e9d1ab"},{"name":"Goblin","chance":22,"hpMin":50,"hpMax":100,"damageMin":16,"damageMax":25,"xpReward":15,"id":"goblin","alt":"Goblin with a dagger","intro":"The goblin bares its teeth and draws a dagger.","color":"#99b76b"},{"name":"Orc","chance":15,"hpMin":160,"hpMax":200,"damageMin":30,"damageMax":50,"xpReward":30,"id":"orc","alt":"Armored orc with a battleaxe","intro":"An armored orc plants its feet and raises a battleaxe.","color":"#bba780"},{"name":"Dark Elf","chance":7,"hpMin":250,"hpMax":350,"damageMin":70,"damageMax":120,"xpReward":50,"id":"elf","alt":"Dark elf with a bow","intro":"The dark elf draws back a bowstring.","color":"#bba0e2"},{"name":"Evil Spirit","chance":3,"hpMin":400,"hpMax":500,"damageMin":150,"damageMax":200,"xpReward":70,"id":"spirit","alt":"Floating black and violet spirit","intro":"A violet spirit rises from the dark.","color":"#e084ff"},{"name":"Cave Bat","chance":7,"hpMin":22,"hpMax":42,"damageMin":9,"damageMax":15,"xpReward":10,"id":"bat","alt":"A black cave bat with indigo wings","intro":"A cave bat drops from the ceiling. Watch its dives.","color":"#aea1ff"},{"name":"Grave Slime","chance":9,"hpMin":39,"hpMax":63,"damageMin":10,"damageMax":18,"xpReward":15,"id":"slime","alt":"A glowing green slime holding a little skull","intro":"A grave slime oozes into your path. Its hits let it regenerate.","color":"#9fe778"},{"name":"Your Shadow","chance":3,"xpReward":55,"id":"shadow","alt":"A black pixel silhouette of a swordsman","intro":"Your shadow steps into the torchlight. It copied your stats and gear bonuses.","color":"#a17bc8"}];
const QUESTS={"qs":[{"key":"old_forge","title":"Old Forge","stages":[{"text":"You find an ancient forge.\nThe flames went out long ago… but the heat still lingers.\n\nIn front of you:\n🔥 A smoldering furnace\n🪜 Tool racks\n🌉 A narrow metal bridge","actions":["Approach the furnace","Inspect the racks","Cross the bridge"]},{"text":"You move deeper into the forge.\nThe walls are covered with marks from old blows.\n\nYou see:\n🕳 A descent into an underground hall\n⚙ Mechanisms of ancient bellows\n🚪 A heavy iron door","actions":["Go downstairs","Inspect the mechanisms","Open the door"]},{"text":"You enter an armory hall.\nThe energy of battle still hangs in the air.\n\nIn front of you:\n🗡 A weapon stand\n📦 A sealed chest\n🌑 A dark passage","actions":["Take a weapon","Open the chest","Enter the passage"]}],"finalText":"You step into Danila's corridors.\nThe silence here feels safe.\n\nYou survived this trial.","deathTexts":["Metal sings in the dark. Then—silence. The forge claims you.","Old chains ring one final time. Your story ends in smoke.","The warmth dies in an instant. Only your blood trail remains in the forge.","You take a step—and the world folds into darkness. There is no way back."]},{"key":"forgotten_cells","title":"Cells of the Forgotten","stages":[{"text":"You find an old prison.\nWhispers rise from the depths.\n\nIn front of you:\n⬇ A stone staircase downward\n🚪 A half-open cell\n💀 A narrow bone tunnel","actions":["Go downstairs","Enter the cell","Take the tunnel"]},{"text":"You discover an execution hall.\nAncient symbols are carved into the floor.\n\nIn front of you:\n🩸 An altar\n🎚 An old lever\n🌉 A gallery above a pit","actions":["Inspect the altar","Pull the lever","Walk the gallery"]},{"text":"A ghost appears before you.\n\nIt does not attack.\nIt only watches.","actions":["Hold its gaze","Prepare for battle","Walk past it"]}],"finalText":"The ghost fades away.\nAn exit stands before you.\n\nYou reach Danila's corridors.","deathTexts":["The whispers grow louder until your mind is torn apart.","Stone walls close in. The prison accepts a new inmate.","Symbols ignite under your feet, and you vanish into the dark.","Ghostly cold pierces your chest. Your heart stops."]},{"key":"spider_catacombs","title":"Spider Catacombs","stages":[{"text":"You enter sticky tunnels.\nEvery step sounds far too loud.","actions":["Burn the webs","Move quietly","Sprint forward"]},{"text":"You discover a nest.","actions":["Inspect the eggs","Move along the wall","Hide behind a rock"]},{"text":"A massive chasm opens before you.","actions":["Run and jump","Climb down","Walk the narrow ledge"]}],"finalText":"You make your way out of the catacombs.\n\nA message is carved into the wall:\n'Not everyone makes it.'","deathTexts":["Webbing tightens around your neck. Air runs out before fear does.","Mandibles click from the dark. The catacombs devour you whole.","Stone slips from beneath your feet. The fall outlasts your life.","Silence is torn by rustling. A moment later, you are part of the nest."]}],"chance":20,"xp":70,"stage":[80,70,60]};
const SELECT_MS=430, DODGE_GRACE_MS=110, RECOVERY_MS=450;
const odds=(rng,n)=>rng()*100<n;
const roll=(rng,lo,hi)=>lo+Math.floor(rng()*(hi-lo+1));
const cap=(v,lo,hi,d)=>Number.isSafeInteger(v)?Math.min(hi,Math.max(lo,v)):d;
function checkedStats(stats={}) {
  const s={};
  for (const [k,v] of Object.entries(base)) {
    const isBase=k==="hp"||k==="damage";
    s[k]=cap(stats[k],isBase?1:0,isBase?100000:100,v);
  }
  return s;
}
const timings={
  skeleton:[1100,350,"The skeleton pulls back its sword."],
  goblin:[980,330,"The goblin crouches before a dagger thrust."],
  orc:[900,260,"The orc lifts its axe overhead."],
  elf:[790,195,"The elf draws its bow."],
  spirit:[680,140,"Violet light gathers in the spirit’s eyes."],
  bat:[860,255,"The bat tucks its wings for a quick dive."],
  batDelayed:[1330,300,"The bat hovers, waiting to fake you out."],
  slime:[1220,345,"The slime swells before lunging. Block or dodge to stop its healing."],
  shadow:[1050,325,"Your shadow raises its sword just like you."]
};
const findMessages={
  chest:"You found a treasure chest.",
  fruit:"A fruit cart stands in the passage.",
  bandage:"You found fresh bandages."
};
function pickMob(rng) {
  let p=rng()*100;
  return ENEMIES.find(m=>(p-=m.chance)<0)||ENEMIES.at(-1);
}
function startRoom(run,now,rng) {
  const n=rng()*100;
  const find=n<18?"chest":n<26?"fruit":n<29?"bandage":odds(rng,QUESTS.chance)?"quest":null;
  const mob=find?null:pickMob(rng);
  const mirror=mob?.id==="shadow"?{...run.stats}:null;
  const hp=mirror?run.playerHp:mob?roll(rng,mob.hpMin,mob.hpMax):0;
  const damage=mirror?mirror.damage:mob?roll(rng,mob.damageMin,mob.damageMax):0;
  run.kind=find||"mob";run.status="ready";run.availableAt=now;
  run.enemyId=mob?.id||null;run.enemyHp=hp;run.enemyMaxHp=mirror?mirror.hp:hp;run.enemyDamage=damage;
  run.mirror=mirror;run.windups=0;run.perfectStreak=0;run.safeEscape=false;
  run.counter=false;run.mirrorStunned=false;run.shadowFollowUp=false;run.reaction=null;
  run.questIndex=find==="quest"?roll(rng,0,QUESTS.qs.length-1):null;run.questStep=0;
  run.message=mob?mob.intro:find==="quest"?"Choose carefully.":findMessages[find];
}
function createRun(stats,{now=Date.now(),rng=secureRandom}={}) {
  const vetted=checkedStats(stats);
  const run={stage:1,stats:vetted,playerHp:vetted.hp};
  startRoom(run,now,rng);
  return run;
}
function canEscape(run) {return run.status!=="dead"&&(run.playerHp>=100||run.safeEscape);}
function currentMob(run) {return ENEMIES.find(m=>m.id===run.enemyId);}
function beginDefense(run,now) {
  run.windups++;
  const key=run.enemyId==="bat"&&run.windups%2===0?"batDelayed":run.enemyId;
  const [duration,windowMs,cue]=timings[key]||timings.skeleton;
  const opensAt=now+SELECT_MS,endsAt=opensAt+duration;
  run.status="defend";
  run.reaction={opensAt,perfectAt:endsAt-windowMs,endsAt,resolveAt:endsAt+DODGE_GRACE_MS,choice:null,cue};
}
function dead(run,message) {run.status="dead";run.playerHp=0;run.message=message;}
function cleared(run,message) {run.status="cleared";run.message=message;}
function act(run,input,now=Date.now(),rng=secureRandom,{stats}={}) {
  const action=input?.action;
  let xp=0,loot=null,loss=false;
  const invalid=(reason="Action not available")=>{throw new RangeError(reason);};
  if (run.status==="retreated"||run.status==="dead") invalid("Run ended");
  if (action==="retreat") {
    if(run.status==="defend"||now<run.availableAt)invalid();
    loss=!canEscape(run);run.status="retreated";run.message="You escaped.";
  } else if(action==="next") {
    if(run.status!=="cleared"||now<run.availableAt)invalid();
    if(stats){run.stats=checkedStats(stats);run.playerHp=Math.min(run.playerHp,run.stats.hp);}
    run.stage++;startRoom(run,now,rng);
  } else if(action==="open") {
    if(run.status!=="ready"||!Object.hasOwn(findMessages,run.kind))invalid();
    if(run.kind==="chest"){loot="chest";cleared(run,"Treasure chest opened. No battle on this floor.");}
    else {
      const amount=run.kind==="fruit"?roll(rng,15,30):70;
      const healed=Math.min(run.stats.hp-run.playerHp,amount);
      run.playerHp+=healed;
      cleared(run,healed?"Recovered "+healed+" HP.":"Your HP is already full.");
    }
  } else if(action==="choose") {
    if(run.status!=="ready"||run.kind!=="quest")invalid();
    const q=QUESTS.qs[run.questIndex],step=run.questStep;
    const stage=q.stages[step],choice=input.choice;
    if(!Number.isSafeInteger(choice)||choice<0||choice>=stage.actions.length)invalid("Invalid quest choice");
    if(!odds(rng,QUESTS.stage[step])) {
      const fate=q.deathTexts[roll(rng,0,q.deathTexts.length-1)];
      dead(run,q.title+" claimed you. "+fate);loss=true;
    } else if(step+1===q.stages.length) {
      xp=QUESTS.xp;cleared(run,q.finalText);
    } else {run.questStep++;run.message="You survived. Choose carefully.";}
  } else if(action==="attack") {
    if(run.kind!=="mob"||run.status!=="ready"||now<run.availableAt)invalid();
    const s=run.stats,m=currentMob(run);
    if(run.mirrorStunned){
      run.mirrorStunned=false;run.shadowFollowUp=true;
      run.message="You miss this strike. Get ready to defend.";beginDefense(run,now);
    }else{
      run.shadowFollowUp=false;
      const counter=run.counter;run.counter=false;
      if(run.safeEscape){run.safeEscape=false;run.perfectStreak=0;}
      if(run.mirror&&odds(rng,run.mirror.dodgeChance)){
        run.message="Your shadow dodges the strike.";beginDefense(run,now);
      }else{
        const crit=odds(rng,s.critChance);
        let dealt=(s.damage+(counter?Math.max(1,Math.floor(s.damage*.25)):0))*(crit?2:1);
        if(run.enemyHp>dealt&&odds(rng,s.doubleStrikeChance))dealt+=s.damage*(odds(rng,s.critChance)?2:1);
        const healed=Math.min(s.hp-run.playerHp,Math.floor(dealt*s.lifestealPercent/100));
        run.enemyHp=Math.max(0,run.enemyHp-dealt);run.playerHp+=healed;
        run.message=(counter?"Counter: ":crit?"Critical hit: ":"You hit for ")+dealt+" damage."+(healed?" Recovered "+healed+" HP.":"");
        if(run.enemyHp===0){xp=m.xpReward;if(odds(rng,45))loot="mob";cleared(run,m.name+" defeated. +"+xp+" XP.");}
        else if(odds(rng,s.stunChance)){run.availableAt=now+1100;run.message+=" "+m.name+" is stunned and misses the turn.";}
        else beginDefense(run,now);
      }
    }
  } else if(action==="block"||action==="dodge") {
    const r=run.reaction;
    if(run.status!=="defend"||!r||r.choice||now<r.opensAt||now>r.resolveAt)invalid("Defense window is closed");
    r.choice=action==="block"?"block":now>=r.perfectAt?"perfect":"early";
  } else if(action==="resolve") {
    const r=run.reaction;
    if(run.status!=="defend"||!r||now<(r.choice?r.endsAt:r.resolveAt))invalid("Attack is still winding up");
    const choice=r.choice;
    run.status="ready";run.reaction=null;run.availableAt=now+RECOVERY_MS;
    if(choice==="perfect") {
      run.perfectStreak++;run.counter=true;
      if(run.perfectStreak>=2)run.safeEscape=true;
      run.message=run.safeEscape?"Perfect dodge. Safe retreat is open, or attack to counter.":"Perfect dodge. Next attack deals +25% damage.";
    } else {
      run.perfectStreak=0;
      if(choice!=="block"&&odds(rng,run.stats.dodgeChance))run.message="Your gear helped you dodge the attack.";
      else {
        const s=run.mirror;
        const crit=choice!=="block"&&s&&odds(rng,s.critChance);
        const double=choice!=="block"&&s&&odds(rng,s.doubleStrikeChance);
        const damage=choice==="block"?Math.max(1,Math.ceil(run.enemyDamage*.30)):run.enemyDamage*(crit?2:1)+(double?run.enemyDamage:0);
        const landed=Math.min(run.playerHp,damage);
        run.playerHp-=landed;
        if(run.playerHp===0){dead(run,currentMob(run).name+" defeated you and threw you into a dungeon cell.");loss=true;}
        else if(choice==="block")run.message="Blocked. You take "+damage+" damage.";
        else {
          const missing=run.enemyMaxHp-run.enemyHp;
          const healed=run.enemyId==="slime"?Math.min(5,missing):s?Math.min(missing,Math.floor(landed*s.lifestealPercent/100)):0;
          run.enemyHp+=healed;
          run.mirrorStunned=!!(s&&!run.shadowFollowUp&&odds(rng,s.stunChance));
          run.message=(choice==="early"?"You dodged too early. ":"")+currentMob(run).name+" hits you for "+damage+" damage."+(healed?" It recovers "+healed+" HP.":"")+(run.mirrorStunned?" You’re stunned.":"");
        }
      }
    }
  } else invalid("Unknown action");
  return {run,xp,loot,loss};
}
function view(run) {
  const q=run.questIndex===null?null:QUESTS.qs[run.questIndex];
  const step=q&&q.stages[run.questStep];
  const quest=q?{key:q.key,title:q.title,step:run.questStep+1,total:q.stages.length,text:step.text,actions:step.actions}:null;
  const enemyName=currentMob(run)?.name||null;
  const {stage,status,kind,enemyId,enemyHp,enemyMaxHp,enemyDamage,playerHp,message,availableAt,reaction}=run;
  return {stage,status,kind,enemyId,enemyName,enemyHp,enemyMaxHp,enemyDamage,playerHp,playerMaxHp:run.stats.hp,playerDamage:run.stats.damage,message,availableAt,canRetreatSafely:canEscape(run),reaction:reaction?{...reaction}:null,quest};
}
module.exports={createRun,act,view};
