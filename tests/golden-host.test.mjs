import assert from 'node:assert/strict';
import test from 'node:test';
import {CARDS, Game, LEGION_POOLS, apply, init, leaders, other, snapshot, start} from '../server/game.mjs';

const host = LEGION_POOLS.custodes;
const id = name => {
  const index = CARDS.findIndex(c => c.name === name);
  assert.ok(index >= 0, name);
  return index;
};
function fixture(leader = 'helian') {
  const game = new Game(init(leader, leader, 'custodes', 'custodes'));
  game.s.turn = game.s.energy = game.s.enemyEnergy = game.s.maxEnergy = 12;
  return game;
}
const add = (g, side, name, token = true) => g.spawn(side, id(name), token);
function hand(g, side, ...names) {
  g.hand(side).splice(0, 9, ...names.map(id));
  g.orkCardMeta(side).hand = names.map(() => null);
}

test('Golden Host deals 22 units and 8 tactics, each branch has playable units', () => {
  assert.deepEqual(Array.from(leaders.custodes), ['helian', 'veyra', 'seviro']);
  assert.equal(new Set(host).size, 30);
  const army = Array.from(host, i => CARDS[i]);
  assert.ok(army.every(c => c.faction === 'custodes'));
  assert.equal(army.filter(c => c.kind === 'tactic').length, 8);
  assert.equal(army.filter(c => c.hostBranch).length, 22);
  for (const branch of ['sun', 'gold', 'sister']) {
    assert.ok(army.some(c => c.hostBranch === branch && c.cost <= 3));
  }
  for (const first of [0, 1]) {
    const players = [{leader:'helian', faction:'custodes'}, {leader:'veyra', faction:'custodes'}];
    const match = start(players, first);
    for (const side of ['p', 'e']) {
      const view = snapshot(match, side).state;
      assert.equal(view.playerHand.length, side === 'p' ? 3 : 4);
      assert.deepEqual(new Set([...view.playerHand, ...view.playerDeck]), new Set(host));
      assert.ok(view.enemyHand.every(x => x === null) && view.enemyDeck.every(x => x === null));
    }
  }
});

for (const side of ['p', 'e']) {
  const foe = other(side);

  test('Golden Host formation follows deployments, casualties and serialized seats ' + side, () => {
    const g = fixture();
    const sun = add(g, side, '太阳哨兵');
    const spare = add(g, side, '太阳盾兵');
    const ranged = g.unitPower(sun, side, '远程');
    assert.equal(sun.hostLinked, false);
    const gold = add(g, side, '禁军侍卫');
    assert.equal(g.unitPower(sun, side, '远程'), ranged + 1);
    assert.equal(g.unitPower(gold, side, '近战'), CARDS[gold.card].m + 1);
    const sister = add(g, side, '寂静检察官');
    const fresh = sister.hp;
    g.damageUnit(side, sister.uid, 1, '技能', foe);
    assert.equal(sister.hp, fresh);
    g.damageUnit(side, sister.uid, 2, '技能', foe);
    assert.equal(sister.hp, fresh - 1);
    g.damageUnit(side, sister.uid, 1, '远程', foe);
    assert.equal(sister.hp, fresh - 2);
    assert.ok(g.units(side).every(u => u.hostTriad));
    const match = JSON.parse(JSON.stringify({state: g.s, active: side, rev: 0}));
    apply(match, side, {type: 'end', rev: 0});
    for (const seat of ['p', 'e']) {
      const view = snapshot(match, seat).state;
      const owner = seat === side ? 'player' : 'enemy';
      assert.equal(view[owner + 'CmdArmor'], 2);
      assert.equal(view[owner + 'Units'].find(u => u.uid === gold.uid).armor, gold.armor + 1);
    }
    const restored = new Game(match.state);
    restored.damageUnit(side, gold.uid, 100, '技能', foe);
    assert.ok(restored.units(side).every(u => u.hostLinked && !u.hostTriad));
    restored.loseUnitHealth(side, spare.uid, 100);
    assert.ok(restored.find(side, sister.uid).hostLinked);
    restored.loseUnitHealth(side, sun.uid, 100);
    const survivor = restored.find(side, sister.uid);
    assert.equal(survivor.hostLinked, false);
    restored.damageUnit(side, survivor.uid, 1, '技能', foe);
    assert.equal(survivor.hp, fresh - 3);
    restored.finishOrkSide(side);
    assert.equal(restored.s[restored.armorKey(side)], 2);
  });

  test('Helian and Seviro reward first matching deployment only, not tokens ' + side, () => {
    for (const [leader, name] of [['helian','禁军盾卫'], ['seviro','太阳盾兵']]) {
      const g = fixture(leader);
      const initial = CARDS[id(name)].armor || 0;
      const role = leader === 'helian' ? '太阳哨兵' : '禁军侍卫';
      const bonus = leader === 'helian' ? 2 : 1;
      add(g, side, role, false);
      assert.equal(add(g, side, name).armor, initial);
      assert.equal(add(g, side, name, false).armor, initial + bonus);
      assert.equal(add(g, side, name, false).armor, initial);
      g.s.turn++;
      assert.equal(add(g, side, name, false).armor, initial + bonus);
      const u = g.units(side)[0];
      const m = g.unitPower(u, side, '近战');
      assert.equal(g.commanderSkill(side), true);
      if (leader === 'helian') {
        assert.equal(g.unitPower(u, side, '近战'), m + 1);
        assert.equal(u.armor, 2);
      } else {
        assert.equal(g.units(side).length, 6);
        assert.equal(g.units(side).at(-1).card, id('太阳盾兵'));
        assert.equal(g.units(side).at(-1).armor, 0);
      }
      g.finishOrkSide(side);
      assert.equal(g.unitPower(u, side, '近战'), m);
    }
  });

  test('Veyra rejects allies, seals enemies and observes two-turn cooldown ' + side, () => {
    const g = fixture('veyra');
    const hp = g.hpKey(side);
    const initial = g.s[hp]--;
    const helper = add(g, side, '寂静追猎者', false);
    add(g, side, '寂静检察官', false);
    assert.equal(g.s[hp], initial);
    assert.equal(g.s[g.armorKey(side)], 1);
    const target = add(g, foe, '禁军神盾无畏');
    const match = {state: g.s, active: side, rev: 0};
    const command = {type: 'skill', actor: 'commander', rev: 0, index: 0};
    const before = JSON.stringify(match);
    assert.throws(() => apply(match, side, {...command, target: helper.uid}));
    assert.equal(JSON.stringify(match), before);
    apply(match, side, {...command, target: target.uid});
    const after = new Game(match.state);
    assert.equal(after.find(foe, target.uid).armor, target.armor - 2);
    assert.ok(after.find(foe, target.uid).legionSealPending);
    after.finishOrkSide(side);
    after.beginSide(foe);
    assert.equal(after.canSkill(foe, after.find(foe, target.uid)), false);
    assert.equal(after.attack(foe, target.uid, 'commander', '近战'), '');
    after.finishOrkSide(foe);
    after.s[after.cmdSkillKey(side)] = false;
    after.s.turn++;
    assert.equal(after.canLegionCommander(side, target.uid), false);
    after.s.turn++;
    assert.equal(after.canLegionCommander(side, target.uid), true);
    after.beginSide(foe);
    assert.equal(after.canSkill(foe, after.find(foe, target.uid)), true);
  });
}

test('Silence chains into a melee-only bonus and can select two distinct living targets', () => {
  const g = fixture();
  const sword = add(g, 'p', '寂静剑誓者');
  const commander = add(g, 'p', '寂静骑士长');
  const shield = add(g, 'e', '禁军神盾无畏');
  const target = add(g, 'e', '禁军日冕重坦');
  assert.equal(sword.ready, true);
  assert.ok(g.useSkill('p', commander.uid));
  assert.ok(shield.legionSealPending && target.legionSealPending);
  const before = shield.hp + shield.armor;
  const attack = g.unitPower(sword, 'p', '近战');
  assert.equal(g.attack('p', sword.uid, shield.uid, '近战'), '');
  assert.equal(before - shield.hp - shield.armor, attack + 2);
  const second = add(g, 'p', '寂静剑誓者');
  const remaining = shield.hp + shield.armor;
  const ranged = g.unitPower(second, 'p', '远程');
  assert.equal(g.attack('p', second.uid, shield.uid, '远程'), '');
  assert.equal(remaining - shield.hp - shield.armor, ranged);
  assert.equal(g.useSkill('p', add(g, 'p', '寂静骑士长').uid), false);
});

test('Muster and carrier respect slots and keep a free summons from spending the deployment passive', () => {
  const g = fixture('seviro');
  const carrier = add(g, 'p', '太阳装甲运兵车');
  for (let i = 0; i < 4; i++) add(g, 'p', '太阳哨兵');
  hand(g, 'p', '三军会师', '三军会师');
  assert.ok(g.playTactic('p', 0));
  assert.equal(g.units('p').length, 6);
  assert.equal(g.units('p')[5].card, id('太阳盾兵'));
  assert.equal(g.units('p')[5].armor, 0);
  const before = JSON.stringify(g.s);
  assert.equal(g.playTactic('p', 0), false);
  assert.equal(g.useSkill('p', carrier.uid), false);
  assert.equal(g.commanderSkill('p'), false);
  assert.equal(JSON.stringify(g.s), before);
  g.damageUnit('p', g.units('p').at(-1).uid, 100);
  assert.ok(g.useSkill('p', carrier.uid));
  assert.equal(g.units('p').at(-1).card, id('太阳哨兵'));
  g.damageUnit('p', g.units('p').at(-1).uid, 100);
  assert.equal(add(g, 'p', '太阳哨兵', false).armor, 1);
});

test('Support skills and temporary bonuses cap health, select the correct branch and expire', () => {
  const g = fixture();
  const medic = add(g, 'p', '太阳医护官');
  const prefect = add(g, 'p', '禁军近卫官');
  const eagle = add(g, 'p', '禁军苍鹰');
  const fortress = add(g, 'p', '禁军神盾无畏');
  prefect.hp -= 4;
  assert.equal(g.useSkill('p', medic.uid, fortress.uid), false);
  assert.ok(g.useSkill('p', medic.uid, prefect.uid));
  assert.equal(prefect.hp, CARDS[prefect.card].hp);
  assert.ok(g.useSkill('p', prefect.uid, medic.uid));
  assert.equal(medic.armor, 2);
  assert.ok(g.useSkill('p', eagle.uid));
  assert.equal(g.unitPower(eagle, 'p', '远程'), CARDS[eagle.card].r + 2);
  fortress.hp--;
  assert.ok(g.useSkill('p', fortress.uid));
  assert.equal(fortress.hp, CARDS[fortress.card].hp);
  g.finishOrkSide('p');
  assert.equal(g.unitPower(eagle, 'p', '远程'), CARDS[eagle.card].r);
  assert.equal(g.unitPower(medic, 'p', '近战'), CARDS[medic.card].m);
  assert.equal(medic.armor, 2);
});

test('Tactics use current branch composition and protect the joint army', () => {
  const g = fixture();
  const sun = add(g, 'p', '太阳哨兵');
  const gold = add(g, 'p', '万夫长近卫');
  const strong = add(g, 'e', '禁军日冕重坦');
  const weak = add(g, 'e', '太阳哨兵');
  hand(g, 'p', '御前列阵', '日耀齐射', '守望誓约', '静默领域');
  const armor = gold.armor;
  assert.ok(g.playTactic('p', 0, gold.uid));
  assert.equal(gold.armor, armor + 4);
  const hp = strong.hp;
  assert.ok(g.playTactic('p', 0, strong.uid));
  assert.equal(strong.hp, hp - 5);
  sun.hp--;
  assert.ok(g.playTactic('p', 0, sun.uid));
  assert.equal(sun.hp, CARDS[sun.card].hp);
  assert.equal(g.unitPower(sun, 'p', '近战'), CARDS[sun.card].m + 2);
  assert.ok(g.playTactic('p', 0, strong.uid));
  assert.ok(strong.legionSealPending);
  delete strong.legionSealPending;
  add(g, 'p', '寂静追猎者');
  g.s.energy = 12;
  hand(g, 'p', '天穹裁决', '皇城壁垒');
  assert.ok(g.playTactic('p', 0));
  assert.equal(g.find('e', weak.uid), undefined);
  assert.ok(strong.legionSealPending);
  g.s.playerHP--;
  assert.ok(g.playTactic('p', 0));
  assert.equal(g.s.playerHP, g.s.playerMaxHP);
  assert.equal(sun.armor, 2);
  g.s.energy = 12;
  assert.ok(g.useSkill('p', gold.uid));
  assert.equal(sun.armor, 4);
  assert.equal(g.unitPower(sun, 'p', '近战'), CARDS[sun.card].m + 4);
  g.finishOrkSide('p');
  assert.equal(g.unitPower(sun, 'p', '近战'), CARDS[sun.card].m);
});

test('Solar Beacon only draws a real, stage-eligible unit and advances the PvP quota', () => {
  const selection = {leader: 'helian', faction: 'custodes'};
  const match = start([selection, selection], 0);
  const g = new Game(match.state);
  hand(g, 'p', '太阳信标');
  g.s.playerDeck = [id('万夫长近卫'), id('太阳哨兵'), id('静默领域')];
  g.orkCardMeta('p').deck = [null, null, null];
  match.state = g.s;
  const before = g.s.playerDrawQuota.draws;
  apply(match, 'p', {type:'play', index:0, rev:0});
  assert.deepEqual(Array.from(match.state.playerHand), [id('太阳哨兵')]);
  assert.deepEqual(Array.from(match.state.playerDeck), [id('万夫长近卫'), id('静默领域')]);
  assert.equal(match.state.playerDrawQuota.draws, (before + 1) % 4);
});

test('Golden Host ranged support distinguishes direct hits, area damage and sealing', () => {
  const g = fixture();
  const gun = add(g, 'p', '太阳重炮车');
  const tank = add(g, 'p', '禁军日冕重坦');
  const inspector = add(g, 'p', '寂静检察官');
  const hunter = add(g, 'p', '寂静追猎者');
  const purifier = add(g, 'p', '寂静焚巫者');
  const defender = add(g, 'e', '万夫长近卫');
  const reserve = add(g, 'e', '禁军铁卫');
  const before = defender.hp + defender.armor;
  const reserveHP = reserve.hp;
  assert.ok(hunter.ready);
  assert.ok(g.useSkill('p', hunter.uid, reserve.uid));
  assert.ok(reserve.legionSealPending);
  assert.equal(reserve.hp, reserveHP);
  assert.ok(g.useSkill('p', inspector.uid, defender.uid));
  assert.ok(defender.legionSealPending);
  assert.equal(defender.armor + defender.hp, before - 2);
  assert.ok(g.useSkill('p', gun.uid, defender.uid));
  assert.equal(defender.armor + defender.hp, before - 6);
  assert.ok(g.useSkill('p', tank.uid, defender.uid));
  assert.equal(defender.armor + defender.hp, before - 13);
  assert.ok(g.useSkill('p', purifier.uid));
  assert.equal(defender.armor + defender.hp, before - 15);
  assert.equal(reserve.hp, reserveHP - 1);
  g.damageUnit('e', reserve.uid, 1, '近战', 'p');
  assert.equal(reserve.hp, reserveHP - 2);
});

test('Flag and standard use different scopes and temporary bonuses stay separate from formation', () => {
  const g = fixture();
  const flag = add(g, 'p', '太阳旗卫');
  const rider = add(g, 'p', '禁军黎明骑手');
  const standard = add(g, 'p', '禁军御旗使');
  const volley = add(g, 'p', '太阳齐射班');
  assert.ok(rider.ready);
  assert.ok(g.useSkill('p', flag.uid));
  assert.equal(rider.armor, 0);
  for (const u of [flag, standard, volley]) assert.equal(u.armor, 1);
  assert.ok(g.useSkill('p', rider.uid));
  assert.ok(g.useSkill('p', volley.uid));
  assert.equal(g.unitPower(rider, 'p', '近战'), CARDS[rider.card].m + 3);
  assert.equal(g.unitPower(volley, 'p', '远程'), CARDS[volley.card].r + 3);
  g.finishOrkSide('p');
  assert.equal(standard.armor, 1);
  assert.equal(g.units('p').reduce((sum, unit) => sum + unit.armor, 0), 5);
  assert.equal(g.unitPower(rider, 'p', '近战'), CARDS[rider.card].m + 1);
  assert.equal(g.unitPower(volley, 'p', '远程'), CARDS[volley.card].r + 1);
  g.damageUnit('p', rider.uid, 100);
  g.damageUnit('p', standard.uid, 100);
  assert.equal(g.unitPower(volley, 'p', '远程'), CARDS[volley.card].r);
});

test('Combined army AI forms all three branches from a legal, affordable hand', () => {
  const g = fixture();
  g.s.enemyEnergy = 4;
  add(g, 'e', '禁军侍卫');
  hand(g, 'e', '万夫长近卫', '三军会师');
  g.aiDeployPhase();
  assert.equal(g.s.enemyEnergy, 0);
  assert.ok(g.units('e').every(u => u.hostTriad));
  assert.equal(g.guards('e').length, 1);
  assert.equal(g.hand('e').length, 1);
  assert.equal(g.hand('e')[0], id('万夫长近卫'));
});

test('AI trades a spare point for a unit via Solar Beacon, never for an empty draw', () => {
  for (const valid of [true, false]) {
    const g = fixture();
    g.s.enemyEnergy = 1;
    hand(g, 'e', '太阳信标');
    g.s.enemyDeck = [id(valid ? '太阳哨兵' : '静默领域')];
    g.orkCardMeta('e').deck = [null];
    g.aiDeployPhase();
    assert.deepEqual([...g.hand('e')], [id(valid ? '太阳哨兵' : '太阳信标')]);
    assert.equal(g.s.enemyEnergy, valid ? 0 : 1);
  }
});
