import assert from 'node:assert/strict';
import test from 'node:test';
import {CARDS, Game, init} from '../server/game.mjs';

const card = name => CARDS.findIndex(c => c.name === name);
const place = (game, side, name) => game.spawn(side, card(name), true);

function battle(leader = 'steel') {
  const g = new Game(init('grukk', leader, 'orks', 'cadia'));
  g.s.turn = 7;
  g.s.enemyEnergy = 7;
  g.s.enemyHand = [];
  return g;
}

test('AI breaks Vanguard and combines three attacks for lethal', () => {
  const g = battle();
  const guard = place(g, 'p', '手枪小子');
  guard.hp = 3;
  g.s.playerHP = 8;
  place(g, 'e', '卡斯尔金');
  place(g, 'e', '重武器小队');
  place(g, 'e', '重武器小队');
  g.beginSide('e');
  g.s.enemyCmdUsed = true;

  g.aiAttackPhase();

  assert.equal(g.find('p', guard.uid), undefined);
  assert.ok(g.s.playerHP <= 0);
  assert.ok(g.s.enemyHP > 0);
});

test('AI removes a unit to survive the combined attacks of two Orks', () => {
  const g = battle();
  g.s.enemyHP = 7;
  g.s.enemyCmdUsed = true;
  const first = place(g, 'p', '兽人小子');
  const second = place(g, 'p', '兽人小子');
  first.hp = second.hp = 2;
  const ally = place(g, 'e', '卡斯尔金');
  ally.hp = 1;
  g.beginSide('e');

  g.aiAttackPhase();

  assert.equal(g.units('p').length, 1);
  assert.equal(g.find('e', ally.uid), undefined);
  assert.equal(g.s.enemyHP, 7);
});

test('AI fills its sixth slot when no Vanguard can be deployed', () => {
  const g = battle();
  for (let count = 0; count < 5; count++) place(g, 'e', '重武器小队');
  g.s.enemyHand = [card('卡斯尔金')];

  g.aiDeployPhase();

  assert.equal(g.units('e').length, 6);
  assert.equal(g.hand('e').length, 0);
});

test('AI uses an affordable finishing skill before spending energy on deployment', () => {
  const g = battle('artillery');
  const foes = [place(g, 'p', '手枪小子'), place(g, 'p', '旗手老大')];
  for (const u of foes) u.hp = 1;
  const cost = g.leader('e').cost;
  g.s.enemyEnergy = cost;
  g.s.enemyHand = [card('卡斯尔金')];

  g.aiOpeningSkill();

  assert.equal(g.units('p').length, 0);
  assert.equal(g.s.enemyEnergy, 0);
  assert.equal(g.s.enemyCmdSkillUsed, true);
});

test('AI spends its last energy on a lethal buff before deploying a guard', () => {
  const g = new Game(init('steel', 'lion', 'cadia', 'angels'));
  g.s.turn = g.s.maxEnergy = g.s.enemyEnergy = 4;
  g.s.playerHP = 7;
  g.s.enemyHand = [card('剑卫老兵')];
  g.aiOpeningSkill();
  assert.ok(g.s.playerHP <= 0);
  assert.equal(g.s.enemyHand.length, 1);
});

test('AI can spend a tactic to break a guard and finish immediately', () => {
  const g = new Game(init('steel', 'azrael', 'cadia', 'angels'));
  g.s.turn = g.s.maxEnergy = g.s.enemyEnergy = 6;
  g.s.playerHP = 2;
  const guard = place(g, 'p', '手枪小子');
  guard.hp = 3;
  g.s.enemyHand = [card('等离子齐射')];
  g.aiOpeningSkill();
  assert.ok(g.s.playerHP <= 0);
  assert.equal(g.units('p').length, 0);
});
