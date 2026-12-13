/* Bounded search using visible combat state. No access to the opponent's hand. */
(function installTacticalPlanner(api) {
  const Game = api.WarpfrontGame;
  const proto = Game.prototype;
  function score(g) {
    if (g.s.enemyHP <= 0) return -1000000;
    if (g.s.playerHP <= 0) return 1000000;
    let result = (g.s.enemyHP - g.s.playerHP) * 2;
    result += (g.s.enemyCmdArmor - g.s.playerCmdArmor) * .6;
    for (const side of ['e', 'p']) {
      for (const u of g.units(side)) {
        const strength = Math.max(g.unitPower(u, side, '近战'), g.unitPower(u, side, '远程'));
        const value = u.hp * .85 + (u.armor || 0) * .5 + strength * 1.4 +
          CARDS[u.card].cost * .7 + g.skillList(u).length * 1.4 +
          (g.guards(side).some(v => v.uid === u.uid) ? 3 : 0);
        result += side === 'e' ? value : -value;
      }
    }
    if (g.guards('e').length && g.units('p').length) {
      const threat=g.units('p').reduce((sum,u)=>sum+Math.max(g.unitPower(u,'p','近战'),g.unitPower(u,'p','远程')),0);
      result += 6 + Math.min(16,threat) * .6;
    }
    return result;
  }
  function moves(g, side, limit = 7) {
    const enemy = side === 'e' ? 'p' : 'e';
    const actors = g.units(side).filter(u => u.ready && !u.stunnedThisTurn).map(u => u.uid);
    if (!g.s[g.cmdUsedKey(side)]) actors.push('commander');
    const targets = g.units(enemy).filter(u => !u.hidden && u.card !== 36).map(u => u.uid);
    if (!g.s[enemy === 'p' ? 'playerMarboHidden' : 'enemyMarboHidden']) targets.push('commander');
    const choices = [];
    for (const actor of actors) {
      for (const mode of ['近战', '远程']) {
        const unit = actor === 'commander' ? null : g.find(side, actor);
        if ((unit ? g.unitPower(unit, side, mode) : g.leaderPower(side, mode)) <= 0) continue;
        const guards = g.guards(enemy).filter(u => !u.hidden && u.card !== 36);
        const commanderBypass = actor === 'commander' && g.s[side === 'e' ? 'enemyMarboBypass' : 'playerMarboBypass'];
        const legalTargets = guards.length && !commanderBypass && !(unit && g.canBypass(unit, mode))
          ? guards.map(u => u.uid) : targets;
        for (const target of legalTargets) {
          const next = new Game(g.s);
          if (next.attack(side, actor, target, mode) !== '') continue;
          choices.push({actor, target, mode, game: next, score: score(next)});
        }
      }
    }
    choices.sort((a, b) => side === 'e' ? b.score - a.score : a.score - b.score);
    return choices.slice(0, limit);
  }
  function replyValue(g) {
    if (Math.abs(score(g)) >= 1000000) return score(g);
    const reply = new Game(g.s);
    reply.s.turn++;
    reply.s.cmdUsed = false;
    reply.beginSide('p');
    const responses = moves(reply, 'p', 1);
    return responses.length ? Math.min(score(g), responses[0].score) : score(g);
  }
  proto.aiAttackPhase = function() {
    const started = performance.now();
    for (let step = 0; step < 7 && this.s.enemyHP > 0 && this.s.playerHP > 0; step++) {
      const base = score(this);
      const options = moves(this, 'e');
      let best = null, bestValue = base;
      for (const option of options) {
        let value = option.score;
        if (value < 1000000 && performance.now() - started < 180) {
          // Consider a second attack with a different actor or target.
          for (const follow of moves(option.game, 'e', 4)) value = Math.max(value, follow.score);
          value = value * .7 + replyValue(option.game) * .3;
        }
        if (value > bestValue + .05) {
          best = option;
          bestValue = value;
        }
      }
      if (!best) break;
      this.attack('e', best.actor, best.target, best.mode);
    }
  };
  // The commander is included in the same search, avoiding an extra suicidal attack.
  proto.aiCommanderAttackPhase = function() {};
  const guardSkills = {
    '极乐侍从': 0,
    '紫金近卫': 0,
    '凤凰卫队': 2
  };
  function activateGuard(g) {
    if (g.guards('e').length) return;
    for (const unit of g.units('e')) {
      const index = guardSkills[CARDS[unit.card].name];
      if (index === undefined || (unit.card === 24 && unit.hp <= 3)) continue;
      if (g.canSkill('e', unit, index) && g.useSkill('e', unit.uid, null, index) && g.guards('e').length) return;
    }
  }
  const deployPhase = proto.aiDeployPhase;
  proto.aiDeployPhase = function() {
    activateGuard(this);
    if (!this.guards('e').length && this.units('e').length < 6) {
      const plans = [];
      for (let index = 0; index < this.hand('e').length; index++) {
        const card = CARDS[this.hand('e')[index]];
        const skill = guardSkills[card.name];
        if (!card.guard && skill === undefined) continue;
        const trial = new Game(this.s);
        const uid = trial.s.nextId;
        const energy = trial.s.enemyEnergy;
        if (!trial.deploy('e', index)) continue;
        const unit = trial.find('e', uid);
        if (!unit) continue;
        if (!card.guard && !trial.useSkill('e', unit.uid, null, skill)) continue;
        if (!trial.guards('e').some(g => g.uid === unit.uid)) continue;
        const cost = energy - trial.s.enemyEnergy;
        plans.push({index, skill, native:!!card.guard, value:(unit.hp + (unit.armor || 0) + 3) / Math.max(1,cost)});
      }
      plans.sort((a,b) => b.value - a.value);
      if (plans.length) {
        const plan = plans[0], uid = this.s.nextId;
        if (this.deploy('e', plan.index) && !plan.native) this.useSkill('e', uid, null, plan.skill);
      }
    }
    return deployPhase.call(this);
  };
  const unitSkillPhase = proto.aiUnitSkillPhase;
  proto.aiUnitSkillPhase = function() {
    activateGuard(this);
    return unitSkillPhase.call(this);
  };
  const deployScore = proto.aiDeployScore;
  proto.aiDeployScore = function(id) {
    const c = CARDS[id];
    let value = deployScore.call(this, id);
    if (c.guard && !this.guards('e').length) {
      const incoming = this.units('p').reduce((n, u) => n + Math.max(this.unitPower(u, 'p', '近战'), this.unitPower(u, 'p', '远程')), 0);
      value += this.s.enemyHP < incoming + 5 ? 15 : 3;
    }
    // Poorly placed healing and shields should not displace a useful deployment.
    if (c.order === 'heal') {
      const missing = this.units('e').reduce((n, u) => Math.max(n, (u.hpMax || CARDS[u.card].hp) - u.hp), 0);
      value = missing ? 3 + Math.min(missing, c.amount) * 1.5 : -100;
    }
    return value;
  };
  const skillTarget = proto.aiBestSkillTarget;
  proto.aiBestSkillTarget = function(side, damage = 0) {
    // Targeted damage skills do not obey ordinary-attack Vanguard interception.
    const options = this.units(side).slice().sort((a, b) => {
      const value = u => {
        const d = this.aiDamageValue(u, damage, side, '技能');
        return d.hpLoss * 2 + d.armorLoss * .4 + this.aiThreatValue(u) * .5 +
          (d.lethal ? 20 + this.aiThreatValue(u) : 0);
      };
      return value(b) - value(a);
    });
    return options[0] || skillTarget.call(this, side, damage);
  };
})(window.WARPFRONT_45);
