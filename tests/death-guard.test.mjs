import assert from 'node:assert/strict';
import test from 'node:test';
import {CARDS, LEGION_POOLS, Game, init, start, apply, snapshot, other, leaders, pvpQuality} from '../server/game.mjs';

const id = name => {
  const result = CARDS.findIndex(c => c.name === name);
  assert.notEqual(result, -1, name);
  return result;
};
const add = (g, side, name) => g.spawn(side, id(name), true);
const cast = (g, s, name, target = null) => {
  g.hand(s).splice(0, 9, id(name));
  g.orkCardMeta(s).hand = [null];
  return g.playTactic(s, 0, target?.uid ?? null);
};
function game(leader = 'plagueMarshal') {
  const g = new Game(init(leader, leader, 'plague', 'plague'));
  g.s.turn = g.s.energy = g.s.enemyEnergy = g.s.maxEnergy = 12;
  return g;
}
function victim(g, side) {
  const u = add(g, side, '战术星际战士');
  u.hp = u.hpMax = 25;
  return u;
}

test('Death Guard deck has 22 unique units, eight tactics, all early draw tiers and three commanders', () => {
  const cards = LEGION_POOLS.plague.map(i => CARDS[i]);
  assert.equal(cards.length, 30);
  assert.equal(new Set(cards.map(c => c.name)).size, 30);
  assert.equal(cards.filter(c => c.kind === 'tactic').length, 8);
  assert.equal(new Set(cards.filter(c => c.cost <= 5).map(pvpQuality)).size, 4);
  assert.equal(leaders.plague.length, 3);
  for (const l of leaders.plague) {
    const g = game(l);
    for (const s of ['p', 'e']) {
      assert.deepEqual(new Set([...g.hand(s), ...g.deck(s)]), new Set(LEGION_POOLS.plague));
    }
  }
});

for (const s of ['p', 'e']) {
  const enemy = other(s);
  test('infection caps at three, ticks only at victim turn end and decays ' + s, () => {
    const g = game();
    const u = victim(g, enemy);
    assert.ok(cast(g, s, '污染源', u));
    assert.equal(u.plagueStacks, 2);
    assert.ok(cast(g, s, '污染源', u));
    assert.equal(u.plagueStacks, 3);
    const remaining = g.s[g.energyKey(s)];
    assert.equal(cast(g, s, '污染源', u), false);
    assert.equal(g.s[g.energyKey(s)], remaining);
    g.finishOrkSide(s);
    assert.equal(u.hp, 25);
    u.armor = 1;
    g.finishOrkSide(enemy);
    assert.equal(u.hp, 23);
    assert.equal(u.armor, 0);
    assert.equal(u.plagueStacks, 2);
    g.finishOrkSide(enemy);
    assert.equal(u.hp, 21);
    g.finishOrkSide(enemy);
    assert.equal(u.hp, 20);
    assert.equal(u.plagueStacks, undefined);
    g.finishOrkSide(enemy);
    assert.equal(u.hp, 20);
  });

  test('shell shields before armour, refreshes only on native units and does not stack ' + s, () => {
    const g = game();
    const guard = add(g, s, '凋零终结者');
    const cultist = add(g, s, '瘟疫教徒');
    assert.ok(g.guards(s).includes(guard));
    assert.equal(guard.armor, 1);
    assert.ok(guard.rotShellReady);
    g.damageUnit(s, guard.uid, 0);
    assert.ok(guard.rotShellReady);
    g.damageUnit(s, guard.uid, 1);
    assert.equal(guard.armor, 1);
    assert.equal(guard.rotShellReady, false);
    g.damageUnit(s, guard.uid, 1);
    assert.equal(guard.armor, 0);
    assert.ok(cast(g, s, '腐锈护层', cultist));
    assert.ok(cast(g, s, '腐锈护层', cultist));
    g.damageUnit(s, cultist.uid, 1);
    g.damageUnit(s, cultist.uid, 1);
    assert.equal(cultist.armor, 3);
    g.beginSide(enemy);
    assert.equal(guard.rotShellReady, false);
    g.beginSide(s);
    assert.equal(guard.rotShellReady, true);
    assert.equal(cultist.rotShellReady, false);
  });

  test('infectious retaliation needs actual health damage and a surviving target ' + s, () => {
    const g = game('rotArchitect');
    const marine = add(g, s, '疫病战士');
    const rider = add(g, enemy, '脓雾骑士');
    const scout = add(g, s, '疫雾斥候');
    assert.ok(scout.hidden);
    assert.ok(rider.ready);
    marine.armor = 5;
    assert.equal(g.attack(enemy, rider.uid, marine.uid, '远程'), '');
    assert.equal(rider.plagueStacks, 1);
    assert.equal(marine.plagueStacks, undefined);
    marine.armor = 0;
    marine.ready = true;
    assert.equal(g.attack(s, marine.uid, rider.uid, '近战'), '');
    assert.equal(marine.plagueStacks, 2);
    assert.equal(rider.plagueStacks, 2);
    scout.ready = true;
    assert.equal(g.attack(s, scout.uid, 'commander', '远程'), '');
    assert.equal(scout.hidden, false);
  });

  test('Marshal and hunter bonuses hit only the real infected defender once per turn ' + s, () => {
    const g = game();
    const guard = add(g, enemy, '死亡寿衣卫士');
    const rear = victim(g, enemy);
    const hunter = add(g, s, '毒沼猎手');
    const hound = add(g, s, '腐朽魔犬');
    guard.hp = guard.hpMax = 40;
    guard.rotShellReady = false;
    assert.ok(g.commanderSkill(s));
    assert.equal(guard.plagueStacks, 1);
    assert.equal(rear.plagueStacks, 1);
    const hit = (u, bonus) => {
      u.ready = true;
      const before = guard.hp;
      const power = g.unitPower(u, s, '远程');
      assert.equal(g.attack(s, u.uid, 'commander', '远程'), '');
      assert.equal(guard.hp, before - power - bonus);
      assert.equal(rear.hp, 25);
    };
    hit(hunter, 3);
    hit(hound, 1);
    g.beginSide(s);
    hit(hunter, 3);
  });

  test('infected casualties from a tick summon once, restore health and preserve the next casualty ' + s, () => {
    const g = game('bellAbbot');
    const key = g.hpKey(s);
    g.s[key] -= 7;
    const before = g.s[key];
    const shepherd = add(g, s, '尸潮牧者');
    for (let i = 0; i < 2; i++) {
      const doomed = victim(g, enemy);
      doomed.hp = doomed.plagueStacks = 1;
    }
    g.finishOrkSide(enemy);
    assert.equal(g.units(enemy).length, 0);
    assert.equal(g.s[key], before + 2);
    assert.equal(g.units(s).length, 2);
    assert.ok(shepherd.plagueSummonUsed);
    const summoned = g.units(s)[1];
    assert.equal(summoned.card, id('行尸群'));
    assert.equal(summoned.token, true);
    assert.equal(summoned.ready, false);
    g.beginSide(s);
    const doomed = victim(g, enemy);
    doomed.hp = doomed.plagueStacks = 1;
    assert.ok(cast(g, s, '凋亡丧钟', doomed));
    assert.equal(g.units(s).length, 2);
    assert.equal(g.s[key], before + 2);
    const infected = victim(g, enemy);
    infected.plagueStacks = 2;
    g.damageUnit(enemy, infected.uid, 25, '技能', s);
    assert.equal(g.units(s).length, 3);
    assert.equal(g.s[key], before + 4);
  });

  test('walkers, banners, carrier, abbot summons respect the six slots and no stat stacking ' + s, () => {
    const g = game('bellAbbot');
    const walker = add(g, s, '行尸群');
    const carrier = add(g, s, '疫病运输车');
    const base = g.unitPower(walker, s, '近战');
    const vehicleBase = g.unitPower(carrier, s, '近战');
    assert.ok(g.useSkill(s, carrier.uid));
    assert.equal(g.unitPower(walker, s, '近战'), base + 1);
    add(g, s, '瘟疫旗手');
    add(g, s, '瘟疫旗手');
    assert.equal(g.unitPower(walker, s, '近战'), base + 2);
    assert.equal(g.unitPower(carrier, s, '近战'), vehicleBase);
    assert.ok(g.commanderSkill(s));
    assert.equal(g.units(s).length, 6);
    assert.equal(g.unitPower(walker, s, '近战'), base + 2);
    const energy = g.s[g.energyKey(s)];
    assert.equal(cast(g, s, '尸群复苏'), false);
    assert.equal(g.s[g.energyKey(s)], energy);
    g.damageUnit(s, walker.uid, 99);
    assert.ok(cast(g, s, '尸群复苏'));
    assert.equal(g.units(s).length, 6);
  });

  test('Architect limits armour to vehicle deployments and validates ally before spending ' + s, () => {
    const g = game('rotArchitect');
    const token = add(g, s, '腐翼无人机');
    const vehicle = g.spawn(s, id('腐翼无人机'), false);
    const marine = g.spawn(s, id('疫病战士'), false);
    assert.equal(vehicle.armor, 2);
    assert.equal(token.armor, 0);
    assert.equal(marine.armor, 0);
    marine.hp--;
    assert.equal(g.commanderSkill(s, victim(g, enemy).uid), false);
    assert.equal(g.s[g.energyKey(s)], 12);
    assert.ok(g.commanderSkill(s, marine.uid));
    assert.equal(g.s[g.energyKey(s)], 10);
    assert.equal(marine.hp, CARDS[marine.card].hp);
    assert.equal(marine.armor, 2);
    g.beginSide(s);
    assert.equal(g.commanderSkill(s, marine.uid), false);
    g.s.turn += 2;
    g.s[g.cmdSkillKey(s)] = false;
    assert.ok(g.commanderSkill(s, marine.uid));
  });
}

test('targeted skills and anti-plague effects use shared mitigation and healing caps', () => {
  const g = game();
  const cultist = add(g, 'p', '瘟疫教徒');
  const medic = add(g, 'p', '腐败医师');
  const sprayer = add(g, 'p', '腐蚀喷手');
  const alchemist = add(g, 'p', '瘟疫炼金师');
  const enemy = victim(g, 'e');
  assert.equal(g.canSkill('p', medic, 0, cultist.uid), false);
  cultist.hp--;
  assert.ok(g.useSkill('p', medic.uid, cultist.uid));
  assert.equal(cultist.hp, CARDS[cultist.card].hp);
  assert.ok(g.useSkill('p', cultist.uid, enemy.uid));
  assert.ok(g.useSkill('p', sprayer.uid, enemy.uid));
  assert.equal(enemy.plagueStacks, 2);
  assert.equal(enemy.hp, 24);
  assert.ok(g.useSkill('p', alchemist.uid, enemy.uid));
  assert.equal(enemy.hp, 18);
  assert.equal(enemy.plagueStacks, undefined);
  enemy.legionUnyielding = true;
  assert.ok(cast(g, 'p', '污染源', enemy));
  g.finishOrkSide('e');
  assert.equal(enemy.hp, 18);
  assert.equal(enemy.legionUnyielding, undefined);
  assert.equal(enemy.plagueStacks, 1);
});

test('drone samples without replacement, area infection respects cap, direct blast removes stacks', () => {
  const g = game();
  const drone = add(g, 'p', '腐翼无人机');
  const crawler = add(g, 'p', '瘟疫爬行者');
  const herald = add(g, 'p', '疫钟使者');
  const shell = add(g, 'p', '疫痕无畏机甲');
  const targets = Array.from({length: 3}, () => victim(g, 'e'));
  assert.ok(g.useSkill('p', drone.uid));
  assert.equal(targets.filter(v => v.hp === 24 && v.plagueStacks === 1).length, 2);
  assert.ok(g.useSkill('p', crawler.uid));
  assert.ok(g.useSkill('p', herald.uid));
  const expected = targets.map(v => v.hp - 2 - v.plagueStacks);
  assert.ok(cast(g, 'p', '瘟疫爆发'));
  assert.deepEqual(targets.map(v => v.hp), expected);
  assert.ok(targets.every(v => v.plagueStacks === undefined));
  g.beginSide('p');
  g.s.energy = 12;
  assert.ok(g.useSkill('p', shell.uid, targets[0].uid));
  assert.equal(targets[0].hp, expected[0] - 4);
});

test('mist, garden, gift, beast and engine interact across side boundaries and seal', () => {
  const g = game();
  const engine = add(g, 'p', '七钟灾厄引擎');
  const beast = add(g, 'p', '腐化巨兽');
  const targets = Array.from({length: 4}, () => victim(g, 'e'));
  beast.hp = 1;
  assert.ok(cast(g, 'p', '疫雾扩散'));
  assert.equal(g.hand('p').length, 1);
  assert.ok(cast(g, 'p', '永腐花园'));
  assert.equal(beast.armor, 1);
  assert.equal(beast.hp, 4);
  assert.ok(cast(g, 'p', '腐败馈赠', beast));
  assert.equal(beast.hp, 7);
  assert.equal(g.unitPower(beast, 'p', '远程'), CARDS[beast.card].r + 1);
  g.finishOrkSide('p');
  assert.equal(beast.hp, 10);
  assert.equal(g.unitPower(beast, 'p', '近战'), CARDS[beast.card].m + 1);
  g.s.energy = 12;
  engine.legionSealPending = true;
  g.beginSide('p');
  assert.equal(g.useSkill('p', engine.uid), false);
  g.finishOrkSide('p');
  g.beginSide('p');
  assert.equal(beast.hp, 13);
  assert.ok(g.useSkill('p', engine.uid, null, 1));
  assert.equal(beast.hp, 16);
  assert.ok(g.useSkill('p', engine.uid));
  assert.ok(targets.every(v => v.hp === 20 && !v.plagueStacks));

});

test('infection ticks respect once-per-turn Ork deaths and Angel damage protection', () => {
  const g = new Game(init('ghazghkull', 'plagueMarshal', 'orks', 'plague'));
  const boys = Array.from({length: 3}, () => add(g, 'p', '兽人小子'));
  boys[1].hp = boys[1].plagueStacks = 1;
  const growth = () => boys.reduce((sum, u) => sum + (u.permanentMelee || 0), 0);
  g.damageUnit('p', boys[0].uid, 99, '技能', 'e');
  assert.equal(growth(), 1);
  g.finishOrkSide('p');
  assert.equal(g.units('p').length, 1);
  assert.equal(growth(), 1);
  g.beginSide('e');
  g.damageUnit('p', add(g, 'p', '兽人小子').uid, 99, '技能', 'e');
  assert.equal(growth(), 2);

  const angels = new Game(init('lion', 'plagueMarshal', 'angels', 'plague'));
  const captain = add(angels, 'p', '拉撒路连长');
  const hp = captain.hp;
  captain.plagueStacks = 2;
  angels.damageUnit('p', captain.uid, 2, '技能', 'e');
  assert.equal(captain.hp, hp);
  angels.finishOrkSide('p');
  assert.equal(captain.hp, hp - 2);
  angels.damageUnit('p', captain.uid, 2, '技能', 'e');
  assert.equal(captain.hp, hp - 2);
});

test('deployment stealth survives turn transitions on both seats until an attack', () => {
  const m = start([{faction:'plague', leader:'plagueMarshal'}, {faction:'angels', leader:'lion'}], 0);
  const g = new Game(m.state);
  const p = add(g, 'p', '疫雾斥候');
  const e = add(g, 'e', '渗透者');
  p.hp = e.hp = 9;
  m.state = g.s;
  apply(m, 'p', {type:'end', rev:0});
  apply(m, 'e', {type:'end', rev:1});
  assert.equal(m.state.playerUnits[0].hidden, true);
  assert.equal(m.state.enemyUnits[0].hidden, true);
  assert.throws(() => apply(m, 'p', {type:'attack', actor:p.uid, target:e.uid, mode:'远程', rev:2}));
  apply(m, 'p', {type:'attack', actor:p.uid, target:'commander', mode:'远程', rev:2});
  assert.equal(m.state.playerUnits[0].hidden, false);
  apply(m, 'p', {type:'end', rev:3});
  apply(m, 'e', {type:'attack', actor:e.uid, target:p.uid, mode:'远程', rev:4});
  assert.equal(m.state.enemyUnits[0].hidden, false);
});

test('AI sets up detonation on a guard only when the follow-up is available', () => {
  for (const [finisher, hp, energy, blocked] of [
    ['瘟疫炼金师', 6, 3, false],
    ['七钟灾厄引擎', 5, 5, false],
    ['凋亡丧钟', 8, 5, false],
    ['瘟疫爆发', 4, 6, false],
    ['瘟疫炼金师', 6, 3, true]
  ]) {
    const g = new Game(init('lion', 'plagueMarshal', 'angels', 'plague'));
    g.s.turn = g.s.maxEnergy = 12;
    g.s.enemyEnergy = energy;
    const hand = [id('污染源')];
    if (CARDS[id(finisher)].kind === 'tactic') hand.push(id(finisher));
    else add(g, 'e', finisher).legionSealed = blocked;
    g.s.enemyHand = hand;
    g.orkCardMeta('e').hand = hand.map(() => null);
    const cheap = add(g, 'p', '战术星际战士');
    const guard = add(g, 'p', '死翼终结者');
    guard.hp = hp;
    guard.armor = 0;
    g.aiDeployPhase();
    assert.ok(g.find('p', cheap.uid));
    assert.equal(!!g.find('p', guard.uid), blocked, finisher);
    if (!blocked) assert.equal(g.s.enemyEnergy, 0);
    else assert.ok(g.hand('e').includes(id('污染源')));
  }
});

test('server snapshots and reconnect preserve only one tick, separate shells and commander cooldown', () => {
  const player = {leader: 'plagueMarshal', faction: 'plague'};
  const m = start([player, player], 0);
  const g = new Game(m.state);
  const guard = add(g, 'e', '腐锈盾卫');
  const hp = guard.hp;
  g.s.energy = 2;
  m.state = g.s;
  apply(m, 'p', {type:'skill', actor:'commander', index:0, rev:0});
  assert.equal(snapshot(m, 'e').state.playerUnits[0].plagueStacks, 1);
  apply(m, 'p', {type:'end', rev:1});
  const restored = JSON.parse(JSON.stringify(m));
  apply(restored, 'e', {type:'end', rev:2});
  const view = snapshot(restored, 'e').state;
  assert.equal(view.playerUnits[0].hp, hp);
  assert.equal(view.playerUnits[0].rotShellReady, false);
  assert.equal(view.playerUnits[0].plagueStacks, undefined);
  assert.equal(view.enemyLegionCooldown, 3);
  assert.throws(() => apply(restored, 'e', {type:'end', rev:2}));
  assert.throws(() => apply(restored, 'p', {type:'skill', actor:'commander', index:0, rev:3}));
  assert.equal(restored.rev, 3);
});
