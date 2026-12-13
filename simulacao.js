// Uma chamada representa um segundo. Os valores são fictícios, em unidades do firmware.
const demo = (() => {
  const { sin, cos, round, exp } = Math;
  const bruto = v => Math.max(-32768, Math.min(32767, round(v)));
  const eventos = ['cw', 'button', 'press', 'ccw', 'cw', 'button', 'ccw', 'press', 'cw'];
  // Impulso inicial de cada gesto nos eixos X, Y, Z do acelerômetro e do giroscópio.
  const gestos = {
    cw:     [ 2900, -1800,  1100,  1150,  -880,  6200],
    ccw:    [-2900,  1800,  1100, -1150,   880, -6200],
    press:  [ -920,   560, -3850,  -950,  1340,   450],
    button: [ 1700,  2900, -1680,  2250,   820,  -780],
    shake:  [11800, -9800,  7800, -8200, 10900,  9500]
  };
  let auto = true, t, evento, proximo, contadores, impulso;

  // A mão inclina e volta a repousar. As janelas de movimento variam de duração.
  function inclinacao(s) {
    if (!auto || s <= 0) return [0, 0];
    const atividade = Math.max(0, 0.55 * sin(s / 5.8) + 0.45 * sin(s / 9.3));
    return [
      atividade * (0.48 * sin(s / 2.9) + 0.16 * cos(s / 7)),
      atividade * (0.52 * cos(s / 3.8) - 0.11 * sin(s / 6))
    ];
  }

  function amostra() {
    const [x, y] = inclinacao(t);
    const [anteriorX, anteriorY] = inclinacao(t - 1);
    // A resposta ao toque se inverte e perde intensidade até cessar.
    function resposta(i) {
      if (!impulso) return 0;
      const idade = t - impulso.inicio;
      const decaimento = impulso.agitar ? 0.55 : 0.82;
      return impulso.eixos[i] * impulso.forca * exp(-idade * decaimento)
        * cos(idade * (impulso.agitar ? 2.8 - i * 0.13 : 2.1 + i * 0.1));
    }
    return {
      ...contadores,
      giros_totais: contadores.giros_cw - contadores.giros_ccw,
      accel: {
        x: bruto(770 + 15200 * sin(x) + 24 * sin(t / 2) + resposta(0)),
        y: bruto(-410 + 15200 * sin(y) * cos(x) + 28 * cos(t / 3) + resposta(1)),
        z: bruto(15200 * cos(x) * cos(y) + 32 * sin(t / 4) + resposta(2))
      },
      gyro: {
        x: bruto(7500 * (y - anteriorY) + 9 * sin(t / 2) + resposta(3)),
        y: bruto(7500 * (anteriorX - x) + 8 * cos(t / 3) + resposta(4)),
        z: bruto(1600 * x * y + 6 * sin(t / 5) + resposta(5))
      },
      temperature: round((28.7 + 0.45 * sin(t / 85) + 0.04 * sin(t / 6)) * 100) / 100
    };
  }

  function next(acao) {
    t++;
    const manual = acao != null;
    if (auto && t >= proximo) {
      // A ação manual tem prioridade sobre a automática no mesmo segundo.
      acao ??= eventos[evento++ % eventos.length];
      proximo = t + 7 + round(2 * sin(t * 0.73) + cos(t * 0.41));
    }
    switch (acao) {
      case 'cw': contadores.giros_cw++; break;
      case 'ccw': contadores.giros_ccw++; break;
      case 'press': contadores.encoder_clicks++; break;
      case 'button': contadores.clicks++; break;
    }
    if (Object.prototype.hasOwnProperty.call(gestos, acao)) {
      impulso = {
        eixos: gestos[acao], inicio: t, agitar: acao === 'shake',
        forca: manual ? 1 : 0.68 + 0.27 * sin(t / 4.1)
      };
    } else if (impulso && t - impulso.inicio > 8) {
      impulso = null;
    }
    return amostra();
  }

  function setAuto(ativo) {
    if (auto === Boolean(ativo)) return;
    auto = Boolean(ativo);
    impulso = null;
    proximo = t + 5;
  }

  function reset() {
    t = evento = 0;
    proximo = 5;
    impulso = null;
    contadores = { giros_cw: 0, giros_ccw: 0, clicks: 0, encoder_clicks: 0 };
    return amostra();
  }

  reset();
  return { next, reset, setAuto, get auto() { return auto; } };
})();
