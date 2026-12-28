import test from 'node:test';
import assert from 'node:assert/strict';
import {CARDS, Game, leaders, start, apply, snapshot, other} from '../server/game.mjs';

const id = name => {
  const index = CARDS.findIndex(c => c.name === name);
  assert.notEqual(index, -1, name);
  return index;
};
const skill = (unit, target) => ({type:'skill', actor:unit.uid, index:0, target:target?.uid ?? null});
function fixture(side, actorFaction, victimFaction) {
  const players = [actorFaction, victimFaction].map(faction => ({faction, leader:leaders[faction][0]}));
  const m = start(players, side === 'p' ? 0 : 1);
  const g = new Game(m.state);
  g.s.turn = g.s.maxEnergy = g.s.energy = g.s.enemyEnergy = 10;
  m.active = side;
  m.state = g.s;
  return {g, m, spawn:(owner, name) => g.spawn(owner, id(name), true)};
}

function reject(m, side, action) {
  const before = JSON.stringify(m);
  assert.throws(() => apply(m, side, {rev:m.rev, ...action}), /invalid action/);
  assert.equal(JSON.stringify(m), before);
}

// Exercise the same serialization boundary as a room reload.
function view(m, side) {
  const restored = JSON.parse(JSON.stringify(m));
  const self = snapshot(restored, side).state;
  const rival = snapshot(restored, other(side)).state;
  assert.deepEqual(self.playerUnits, rival.enemyUnits);
  assert.deepEqual(self.enemyUnits, rival.playerUnits);
  assert.equal(self.energy, rival.enemyEnergy);
  for (const s of [self, rival]) {
    for (const zone of ['enemyHand', 'enemyDeck', 'enemyDiscard']) assert.ok(s[zone].every(v => v === null));
    for (const key of ['playerDrawQuota', 'enemyDrawQuota', 'enemyLegionCards']) assert.ok(!(key in s));
  }
  return self;
}

for (const side of ['p', 'e']) {
  const opponent = other(side);
  test('Titan clears armour and shared reductions before damage for seat ' + side, () => {
    for (const [faction, name] of [
      ['plague', '凋零终结者'], ['custodes', '寂静骑士长'], ['inner', '死翼骑士'],
      ['angels', '拉撒路连长'], ['emperors', '紫金近卫']
    ]) {
      const {m, g, spawn} = fixture(side, 'emperors', faction);
      const titan = spawn(side, '声波骑士泰坦');
      const defender = spawn(opponent, name);
      if (faction === 'custodes') {
        spawn(opponent, '禁军铁卫');
        assert.ok(defender.hostLinked);
      }
      if (faction === 'inner') {
        g.hand(opponent)[0] = id('黑暗守望者');
        assert.ok(g.playTactic(opponent, 0, defender.uid));
        assert.ok(defender.legionWatcher && defender.legionUnyielding);
      }
      if (faction === 'emperors') assert.ok(g.useSkill(opponent, defender.uid));
      const cast = skill(titan);
      apply(m, side, {rev:0, ...cast});
      reject(m, side, cast);
      reject(m, side, {rev:0, ...cast});
      assert.equal(view(m, side).enemyUnits[0].hp, defender.hp - 5, name);
      apply(m, side, {rev:1, type:'end'});
      const after = view(m, side).enemyUnits[0];
      // The Titan removes reductions, not the guard's separate start-turn heal.
      assert.equal(after.hp, defender.hp - 5 + Number(faction === 'emperors'), name);
      assert.equal(after.armor, 0);
      assert.ok(after.damageReductionDisabled);
      assert.ok(!after.rotShellReady && !after.legionUnyielding && !after.legionWatcher);
    }
  });

  test('plague stacks and failed casts stay synchronized for seat ' + side, () => {
    const {m, g, spawn} = fixture(side, 'plague', 'cadia');
    const herald = spawn(side, '疫钟使者');
    const target = spawn(opponent, '重武器小队');
    g.hand(side)[0] = g.hand(side)[1] = id('污染源');
    const infect = {type:'play', index:0, target:target.uid};
    reject(m, side, {...infect, target:herald.uid});
    apply(m, side, {rev:0, ...infect});
    apply(m, side, {rev:1, ...skill(herald)});
    reject(m, side, skill(herald));
    reject(m, side, infect);
    assert.equal(view(m, side).enemyUnits[0].plagueStacks, 3);
    apply(m, side, {rev:2, type:'end'});
    apply(m, opponent, {rev:3, type:'end'});
    const after = view(m, opponent).playerUnits[0];
    assert.equal(after.plagueStacks, 2);
    assert.equal(after.hp, target.hp - 3);
  });

  test('Sister seal blocks a legacy skill but leaves its attack available for seat ' + side, () => {
    const {m, spawn} = fixture(side, 'custodes', 'cadia');
    const sister = spawn(side, '寂静追猎者');
    const guard = spawn(side, '禁军铁卫');
    const target = spawn(opponent, '重武器小队');
    apply(m, side, {rev:0, ...skill(sister, target)});
    reject(m, side, skill(sister, target));
    assert.ok(view(m, side).enemyUnits[0].legionSealPending);
    apply(m, side, {rev:1, type:'end'});
    assert.ok(view(m, opponent).playerUnits[0].legionSealed);
    reject(m, opponent, skill(target));
    apply(m, opponent, {rev:2, type:'attack', actor:target.uid, target:guard.uid, mode:'远程'});
    assert.ok(view(m, side).playerUnits[1].hp < guard.hp);
    apply(m, opponent, {rev:3, type:'end'});
    assert.ok(!view(m, side).enemyUnits[0].legionSealed);
    apply(m, side, {rev:4, type:'end'});
    apply(m, opponent, {rev:5, ...skill(target)});
  });
}
