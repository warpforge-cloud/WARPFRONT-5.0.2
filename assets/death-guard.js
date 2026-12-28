/* Death Guard. All persistent status belongs to the match or a live unit.
   Card definitions and commander IDs are shared by the client and room server. */
(function installDeathGuard(api) {
  api.registerArmy('plague', ({
    unit, tactic, skill, ids, commanders, foe, card, heal, hit, sample, hpMax,
    slots, chief, prefix, proto, CARDS
  }) => {
    const enemies = (g, s) => g.units(foe(s));
    const canSummon = (g, s) => slots(g, s) > 0;
    const hasEnemies = (g, s) => enemies(g, s).length > 0;
    const canInfect = u => (u.plagueStacks || 0) < 3;
    const canSpread = (g, s) => enemies(g, s).some(canInfect);
    const wounded = u => u.hp < hpMax(u);
    const high = 'high', medium = 'medium', low = 'low';

    function infect(g, victim, count = 1) {
      const before = victim.plagueStacks || 0;
      if (before >= 3 || victim.hp <= 0) return;
      victim.plagueStacks = Math.min(3, before + count);
      g.log(card(victim).name + '受到疫染（' + victim.plagueStacks + '/3）。');
    }

    function infectSurvivor(g, s, victim, damage) {
      hit(g, s, victim, damage);
      if (g.find(foe(s), victim.uid)) infect(g, victim);
    }

    // Detonation consumes the infection before dealing damage. A detonation
    // kill cannot also trigger "dies while infected" rewards.
    function detonate(g, s, victim, base, perStack) {
      const stacks = victim.plagueStacks || 0;
      delete victim.plagueStacks;
      if (stacks) g.log(card(victim).name + '的' + stacks + '层疫染被引爆。');
      hit(g, s, victim, base + stacks * perStack);
    }

    function summon(g, s, count) {
      for (let i = 0; i < count && canSummon(g, s); i++) {
        g.spawn(s, ids.walker, true);
      }
    }

    unit('walker', '行尸群', 1, 3, 1, 0, '有其他友方行尸群在场时，近战+1。', [], {quality: low});
    unit('cultist', '瘟疫教徒', 1, 2, 1, 1, '无', [
      skill('播疫', 1, '指定敌军获得1层疫染。', (g, s, u, v) => infect(g, v),
        'enemy', (g, s, u, v) => canInfect(v))
    ], {quality: medium});
    unit('sprayer', '腐蚀喷手', 2, 4, 1, 2, '无', [
      skill('蚀雾', 1, '对指定敌军造成1点技能伤害，存活则施加1层疫染。',
        (g, s, u, v) => infectSurvivor(g, s, v, 1), 'enemy')
    ], {quality: medium});
    unit('marine', '疫病战士', 3, 6, 3, 2, '普通攻击或反击使敌军损失生命，若其存活则施加1层疫染。',
      [], {infectOnWound: 1, quality: high});
    unit('shield', '腐锈盾卫', 2, 4, 2, 1, '先锋。朽壳。', [], {guard: true, rotShell: true, quality: high});
    unit('shepherd', '尸潮牧者', 3, 5, 2, 1,
      '每轮首个带疫染的敌军因伤害阵亡时，召唤1名行尸群。己方回合开始时重置。', [], {quality: high});
    unit('scout', '疫雾斥候', 2, 3, 2, 2, '部署时隐身，首次普通攻击后解除。', [],
      {deploymentStealth: true, quality: medium});
    unit('medic', '腐败医师', 3, 5, 1, 2, '无', [
      skill('再生孢子', 1, '指定受伤的友方步兵恢复3点生命。', (g, s, u, v) => heal(v, 3),
        'allyInf', (g, s, u, v) => card(v).inf && wounded(v))
    ], {quality: high});
    unit('banner', '瘟疫旗手', 4, 6, 2, 2,
      '在场时，其他友方死亡守卫步兵近战+1。同名光环不叠加。', [], {quality: high});
    unit('hunter', '毒沼猎手', 4, 5, 1, 4, '主动远程攻击带疫染的敌军时，伤害+2。', [], {quality: medium});
    unit('herald', '疫钟使者', 4, 6, 2, 2, '无', [
      skill('疫钟长鸣', 2, '所有敌军获得1层疫染。', (g, s) => {
        for (const v of enemies(g, s)) infect(g, v);
      }, 'none', canSpread)
    ], {quality: high});
    unit('drone', '腐翼无人机', 5, 7, 2, 4, '无', [
      skill('腐雾扫射', 2, '随机对至多两名不同的敌军各造成1点技能伤害，存活则施加1层疫染。', (g, s) => {
        for (const v of sample(enemies(g, s))) infectSurvivor(g, s, v, 1);
      }, 'none', hasEnemies)
    ], {vehicle: true, quality: medium});
    unit('terminator', '凋零终结者', 5, 8, 3, 3, '先锋。朽壳。部署时获得1点护甲。',
      [], {guard: true, rotShell: true, armor: 1, quality: high});
    unit('alchemist', '瘟疫炼金师', 4, 6, 2, 3, '无', [
      skill('催化引爆', 2, '对指定敌军造成2点技能伤害，引爆其全部疫染，每层额外造成2点伤害。',
        (g, s, u, v) => detonate(g, s, v, 2, 2), 'enemy')
    ], {quality: high});
    unit('shroud', '死亡寿衣卫士', 6, 10, 5, 1, '先锋。朽壳。主动近战攻击带疫染的敌军时，伤害+2。',
      [], {guard: true, rotShell: true, quality: high});
    unit('carrier', '疫病运输车', 5, 10, 2, 3, '无', [
      skill('卸载尸潮', 1, '召唤1名行尸群。', (g, s) => summon(g, s, 1), 'none', canSummon)
    ], {vehicle: true, quality: medium});
    unit('hound', '腐朽魔犬', 3, 4, 3, 1, '紧急部署。主动攻击带疫染的敌军时，伤害+1。',
      [], {rush: true, quality: high});
    unit('rider', '脓雾骑士', 6, 9, 4, 3, '紧急部署。普通攻击或反击使敌军损失生命，若其存活则施加2层疫染。',
      [], {rush: true, infectOnWound: 2, quality: high});
    unit('dread', '疫痕无畏机甲', 7, 14, 6, 3, '先锋。朽壳。', [
      skill('锈蚀冲击', 2, '对指定敌军造成4点技能伤害。', (g, s, u, v) => hit(g, s, v, 4), 'enemy')
    ], {guard: true, rotShell: true, vehicle: true, quality: high});
    unit('crawler', '瘟疫爬行者', 8, 15, 2, 7, '先锋。', [
      skill('瘴气覆盖', 3, '对所有敌军造成2点技能伤害，存活则施加1层疫染。', (g, s) => {
        for (const v of enemies(g, s).slice()) infectSurvivor(g, s, v, 2);
      }, 'none', hasEnemies)
    ], {guard: true, vehicle: true, quality: high});
    unit('beast', '腐化巨兽', 9, 19, 8, 3, '朽壳。己方回合结束时，每名带疫染的敌军使自身恢复1点生命，至多3点。',
      [], {rotShell: true, quality: high});
    unit('engine', '七钟灾厄引擎', 12, 24, 7, 9, '先锋。朽壳。', [
      skill('第七响', 4, '对所有敌军造成3点技能伤害，引爆其全部疫染，每层额外造成1点伤害。', (g, s) => {
        for (const v of enemies(g, s).slice()) detonate(g, s, v, 3, 1);
      }, 'none', hasEnemies),
      skill('疫潮再生', 3, '其他友军恢复3点生命。', (g, s, u) => {
        for (const v of g.units(s)) if (v !== u) heal(v, 3);
      }, 'none', (g, s, u) => g.units(s).some(v => v !== u && wounded(v)))
    ], {guard: true, rotShell: true, vehicle: true, quality: high});

    tactic('source', '污染源', 1, '指定敌军获得2层疫染。', 'enemy',
      (g, s, v) => infect(g, v, 2), (g, s, v) => canInfect(v));
    tactic('coating', '腐锈护层', 2, '指定友军获得2点护甲及一次朽壳保护。', 'ally',
      (g, s, u) => { u.armor += 2; if (!u.damageReductionDisabled) u.rotShellReady = true; });
    tactic('revival', '尸群复苏', 3, '召唤2名行尸群，受空位限制。', null,
      (g, s) => summon(g, s, 2), canSummon);
    tactic('mist', '疫雾扩散', 3, '所有敌军获得1层疫染，抽1张牌。', null, (g, s) => {
      for (const v of enemies(g, s)) infect(g, v);
      g.draw(s);
    });
    tactic('gift', '腐败馈赠', 3, '指定友军永久近战和远程各+1，并恢复3点生命。', 'ally',
      (g, s, u) => { u.buff++; heal(u, 3); });
    tactic('toll', '凋亡丧钟', 4, '对指定敌军造成4点技能伤害，引爆其全部疫染，每层额外造成2点伤害。', 'enemy',
      (g, s, v) => detonate(g, s, v, 4, 2));
    tactic('outbreak', '瘟疫爆发', 5, '对所有敌军造成2点技能伤害，引爆其全部疫染，每层额外造成1点伤害。', null,
      (g, s) => {
        for (const v of enemies(g, s).slice()) detonate(g, s, v, 2, 1);
      }, hasEnemies);
    tactic('garden', '永腐花园', 6, '所有友军恢复3点生命并获得1点护甲，所有敌军获得1层疫染。', null,
      (g, s) => {
        for (const u of g.units(s)) { heal(u, 3); u.armor++; }
        for (const v of enemies(g, s)) infect(g, v);
      }, (g, s) => g.units(s).length > 0 || canSpread(g, s));

    commanders.plagueMarshal = {
      name: '瘟疫元帅·莫尔岑', hp: 40, m: 3, r: 2, cost: 2,
      passive: '凋零追击：每个己方回合首次主动攻击带疫染的敌军时，该次伤害+1。',
      skill: '腐败之风：所有敌军获得1层疫染。冷却2回合。',
      valid: canSpread,
      run(g, s) { for (const v of enemies(g, s)) infect(g, v); }
    };
    commanders.bellAbbot = {
      name: '七钟修院长·乌铎', hp: 39, m: 2, r: 3, cost: 3,
      passive: '生命轮回：每轮首个带疫染的敌军因伤害阵亡时，指挥官恢复2点生命。己方回合开始时重置。',
      skill: '行尸集结：召唤2名行尸群，受空位限制。冷却2回合。',
      valid: canSummon,
      run(g, s) { summon(g, s, 2); }
    };
    commanders.rotArchitect = {
      name: '腐朽铸师·赫斯克', hp: 41, m: 2, r: 3, cost: 2, target: 'ally',
      passive: '锈甲铸造：从手牌部署的每辆友方载具获得2点护甲。',
      skill: '污秽修复：指定友军恢复3点生命并获得2点护甲。冷却2回合。',
      valid: (g, s, u) => !!u,
      run(g, s, u) { heal(u, 3); u.armor += 2; }
    };

    const spawn = proto.spawn;
    proto.spawn = function(s, id, token) {
      const u = spawn.call(this, s, id, token);
      if (!u || CARDS[id].faction !== 'plague') return u;
      if (card(u).rotShell) u.rotShellReady = true;
      if (id === ids.scout) u.hidden = true;
      if (!token && card(u).vehicle && chief(this, s) === 'rotArchitect') u.armor += 2;
      return u;
    };

    const power = proto.unitPower;
    proto.unitPower = function(u, s, mode) {
      const value = power.call(this, u, s, mode);
      if (mode !== '近战' || !u || u.forceMeleeZero || card(u).faction !== 'plague' || !card(u).inf) return value;
      const allies = this.units(s);
      const swarm = u.card === ids.walker && allies.some(v => v !== u && v.card === ids.walker);
      const banner = allies.some(v => v !== u && v.card === ids.banner);
      return value + Number(swarm) + Number(banner);
    };

    const attackBonus = proto.legionAttackBonus;
    proto.legionAttackBonus = function(s, actor, victim, mode) {
      let bonus = attackBonus.call(this, s, actor, victim, mode);
      if (!victim.plagueStacks) return bonus;
      if (actor?.card === ids.hunter && mode === '远程') bonus += 2;
      if (actor?.card === ids.shroud && mode === '近战') bonus += 2;
      if (actor?.card === ids.hound) bonus++;
      const key = prefix(s) + 'PlaguePursuitUsed';
      if (chief(this, s) === 'plagueMarshal' && !this.s[key]) {
        this.s[key] = true;
        bonus++;
        this.log('凋零追击触发，额外造成1点伤害。');
      }
      return bonus;
    };

    const shield = proto.legionShield;
    proto.legionShield = function(u, amount, mode) {
      const remaining = shield.call(this, u, amount, mode);
      if (remaining <= 0 || !u.rotShellReady || u.damageReductionDisabled) return remaining;
      u.rotShellReady = false;
      this.log(card(u).name + '消耗朽壳，抵消1点伤害。');
      return remaining - 1;
    };

    function infectionDeath(g, s) {
      const healKey = prefix(s) + 'PlagueRebirthUsed';
      if (chief(g, s) === 'bellAbbot' && !g.s[healKey]) {
        g.s[healKey] = true;
        const hp = g.hpKey(s);
        g.s[hp] = Math.min(g.s[prefix(s) + 'MaxHP'], g.s[hp] + 2);
        g.log('生命轮回触发。');
      }
      for (const u of g.units(s).filter(v => v.card === ids.shepherd && !v.plagueSummonUsed)) {
        u.plagueSummonUsed = true;
        summon(g, s, 1);
      }
    }

    const damage = proto.damageUnit;
    proto.damageUnit = function(s, uid, amount, mode, source, options) {
      const victim = this.find(s, uid);
      const lost = damage.call(this, s, uid, amount, mode, source, options);
      if (!victim) return lost;
      if (victim.hp <= 0) {
        if (victim.plagueStacks) infectionDeath(this, foe(s));
        return lost;
      }
      if (lost > 0 && source === foe(s) && (mode === '近战' || mode === '远程')) {
        const attacker = this._wfActiveSources?.[source];
        const stacks = attacker && card(attacker).infectOnWound;
        if (stacks) infect(this, victim, stacks);
      }
      return lost;
    };

    const begin = proto.beginSide;
    proto.beginSide = function(s) {
      const side = prefix(s);
      delete this.s[side + 'PlaguePursuitUsed'];
      delete this.s[side + 'PlagueRebirthUsed'];
      for (const u of this.units(s)) {
        if (card(u).rotShell && !u.damageReductionDisabled) u.rotShellReady = true;
        delete u.plagueSummonUsed;
      }
      begin.call(this, s);
    };

    const finish = proto.finishOrkSide;
    proto.finishOrkSide = function(s) {
      // Resolve casualties before the base hook clears once-per-turn flags
      // (Ghazghkull's death trigger, Lazarus's skill reduction, etc.).
      if (!this.units(s).some(u => u.plagueStacks || u.card === ids.beast)) return finish.call(this, s);
      const afflicted = enemies(this, s).filter(u => u.plagueStacks).length;
      // Snapshot the formation so that casualties cannot skip the following
      // unit, and a summon triggered by a casualty never joins the same tick.
      for (const u of this.units(s).slice()) {
        if (u.hp <= 0) continue;
        if (u.card === ids.beast && afflicted) heal(u, Math.min(3, afflicted));
        if (!u.plagueStacks) continue;
        this.log(card(u).name + '结算' + u.plagueStacks + '层疫染。');
        this.damageUnit(s, u.uid, u.plagueStacks, '技能', foe(s));
        if (--u.plagueStacks === 0) delete u.plagueStacks;
      }
      return finish.call(this, s);
    };

    const threat = proto.aiThreatValue;
    proto.aiThreatValue = function(u) {
      const value = threat.call(this, u);
      if (!u || card(u).faction !== 'plague') return value;
      if (u.card === ids.banner || u.card === ids.shepherd || u.card === ids.herald ||
          u.card === ids.medic || u.card === ids.alchemist) return value + 3;
      return value;
    };

    // The planner already simulates each setup action. Give it credit only
    // for a lethal follow-up it can still afford on that simulated board.
    // Read the AI's own hand and public units, never the opponent's hand.
    function enablesKill(g, u) {
      const health = u.hp + u.armor + (u.rotShellReady ? 1 : 0) +
        (u.legionWatcher ? 3 : u.legionUnyielding ? 2 : 0) +
        (u.permanentDamageReduction || 0) + Number(!!card(u).reduction);
      const lethal = (base, per) => health > base && health <= base + per * u.plagueStacks;
      for (const actor of g.units('e')) {
        if (actor.card === ids.alchemist && lethal(2, 2) && g.canSkill('e', actor, 0, u.uid)) return true;
        if (actor.card === ids.engine && lethal(3, 1) && g.canSkill('e', actor, 0)) return true;
      }
      return g.hand('e').some((id, index) =>
        ((id === ids.toll && lethal(4, 2)) || (id === ids.outbreak && lethal(2, 1))) &&
        g.handCardCost('e', index) <= g.s.enemyEnergy);
    }

    const position = proto.armyPositionValue;
    proto.armyPositionValue = function(u) {
      const value = position.call(this, u);
      if (!u.plagueStacks || this.s.enemyFaction !== 'plague' ||
          this.s.enemyEnergy < 2 || !this.find('p', u.uid)) return value;
      if (!enablesKill(this, u)) return value;
      const priority = 1 + .4 * card(u).cost + Number(this.guards('p').includes(u));
      return value - Math.min(5, priority);
    };
  }, {
    cultist:'support', sprayer:'ranged', shepherd:'command', scout:'recon', medic:'medical',
    banner:'support', hunter:'sniper', herald:'control', drone:'airstrike', alchemist:'demolition',
    carrier:'transport', rider:'heavy', crawler:'artillery', beast:'heavy', engine:'strategic',
    source:'control', coating:'defense', mist:'control', gift:'support', toll:'demolition',
    outbreak:'areaFire', garden:'medical'
  });
})(window.WARPFRONT_45);
