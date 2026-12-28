import assert from 'node:assert/strict';
import {Game,init,leaders,over,perspective} from '../server/game.mjs';

for(const [a,la] of Object.entries(leaders))for(const [b,lb] of Object.entries(leaders)){
  let state=init(la[0],lb[lb.length-1],a,b);
  let active='p',actions=0;
  const began=performance.now();
  while(!over(state)&&actions<160){
    const view=active==='p'?'e':'p';
    const g=new Game(perspective(state,view));
    // The AI always evaluates from seat e after the perspective swap.
    g.s.aiFirst=view==='e';
    g.aiOpeningSkill?.();
    if(!over(g.s)){
      g.aiDeployPhase();g.aiCommanderSkillPhase();g.aiUnitSkillPhase();g.aiAttackPhase();g.aiCommanderAttackPhase();
    }
    assert.ok(!g.s.logs.some(m=>m.includes('环节异常')),g.s.logs[0]);
    assert.ok(g.units('e').length<=6&&g.hand('e').length<=9&&g.s.enemyEnergy>=0);
    delete g.s.aiFirst;
    state=perspective(g.s,view);
    if(!over(state)){
      const live=new Game(state);
      if(active==='p'){live.online=true;live.endTurn();active='e';}
      else{
        live.finishOrkSide?.('e');
        for(const u of live.units('e'))u.ready=false;
        live.finishEnemyEffects();live.finishMarbo();
        live.playerNextRound();
        active='p';
      }
      state=live.s;
    }
    actions++;
  }
  assert.ok(over(state),a+' '+b+' did not finish');
  console.log(a,b,actions,state.playerHP,state.enemyHP,Math.round(performance.now()-began));
}
