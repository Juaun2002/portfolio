const semMovimento = matchMedia('(prefers-reduced-motion: reduce)');
const temMouse = matchMedia('(hover: hover) and (pointer: fine)');

// ---------- luz da persiana (WebGL puro) ----------

const VERTEX = `
attribute vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAGMENT = `
precision highp float;
uniform vec2 tela;
uniform float abertura; // 0 fechada, 1 aberta
uniform vec2 sol;       // desvio causado pelo mouse

float ruido(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
    vec2 uv = gl_FragCoord.xy / tela;
    vec2 p = vec2((uv.x - 0.5) * tela.x / tela.y, uv.y - 0.5) + sol;

    // a luz entra inclinada, na mesma direção das sombras da foto
    float v = p.y + p.x * 0.42;
    float penumbra = mix(0.05, 0.17, uv.x); // mais longe da janela, mais difusa

    float faixa = abs(fract(v * 6.5) - 0.5);
    float vao = mix(-penumbra, 0.27, abertura);
    float luz = 1.0 - smoothstep(vao - penumbra, vao + penumbra, faixa);

    // moldura da janela: um montante vertical e as bordas
    float h = p.x + p.y * 0.12;
    luz *= smoothstep(0.012, 0.045, abs(h + 0.42));
    luz *= smoothstep(-0.52, -0.30, v) * (1.0 - smoothstep(0.34, 0.56, v));

    // some antes de chegar na próxima seção
    luz *= smoothstep(0.0, 0.35, uv.y);

    vec3 parede = vec3(0.090, 0.067, 0.047);
    vec3 quente = vec3(0.300, 0.205, 0.120);
    float textura = ruido(floor(gl_FragCoord.xy)) - 0.5;
    vec3 cor = parede + quente * luz * (1.0 + textura * 0.10);
    gl_FragColor = vec4(cor + textura / 255.0, 1.0);
}`;

function criarLuz(canvas) {
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false });
    if (!gl) return null;

    const programa = gl.createProgram();
    for (const [tipo, fonte] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
        const shader = gl.createShader(tipo);
        gl.shaderSource(shader, fonte);
        gl.compileShader(shader);
        gl.attachShader(programa, shader);
    }
    gl.linkProgram(programa);
    if (!gl.getProgramParameter(programa, gl.LINK_STATUS)) return null;
    gl.useProgram(programa);

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const posicao = gl.getAttribLocation(programa, 'p');
    gl.enableVertexAttribArray(posicao);
    gl.vertexAttribPointer(posicao, 2, gl.FLOAT, false, 0, 0);

    const u = nome => gl.getUniformLocation(programa, nome);
    const uTela = u('tela'), uAbertura = u('abertura'), uSol = u('sol');

    const atual = { abertura: 0, x: 0, y: 0 };
    const alvo = { abertura: 1, x: 0, y: 0 };
    let quadro = 0;
    let anterior = 0;

    function desenhar(agora) {
        const dt = Math.min((agora - anterior) / 1000, 0.05);
        anterior = agora;
        let parado = true;
        for (const chave in alvo) {
            const falta = alvo[chave] - atual[chave];
            if (semMovimento.matches || Math.abs(falta) < 0.0005) {
                atual[chave] = alvo[chave];
            } else {
                atual[chave] += falta * (1 - Math.exp(-dt * 4));
                parado = false;
            }
        }
        gl.uniform2f(uTela, canvas.width, canvas.height);
        gl.uniform1f(uAbertura, atual.abertura);
        gl.uniform2f(uSol, atual.x, atual.y);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        // só gasta GPU enquanto algo está mudando
        quadro = parado ? 0 : requestAnimationFrame(desenhar);
    }

    function pedirQuadro() {
        if (quadro) return;
        anterior = performance.now();
        quadro = requestAnimationFrame(desenhar);
    }

    new ResizeObserver(() => {
        if (!canvas.clientWidth) return;
        canvas.width = canvas.clientWidth;
        canvas.height = canvas.clientHeight;
        gl.viewport(0, 0, canvas.width, canvas.height);
        pedirQuadro();
    }).observe(canvas);

    // sem contexto, sobra o fundo liso da página
    canvas.addEventListener('webglcontextlost', () => {
        cancelAnimationFrame(quadro);
        canvas.hidden = true;
    });

    return {
        abrir(aberta) {
            alvo.abertura = aberta ? 1 : 0;
            pedirQuadro();
        },
        inclinar(x, y) {
            alvo.x = x * 0.05;
            alvo.y = y * 0.04;
            pedirQuadro();
        },
    };
}

const hero = document.querySelector('.hero');
const canvas = document.querySelector('.luz');
const luz = criarLuz(canvas);

if (luz) {
    hero.addEventListener('pointermove', evento => {
        if (semMovimento.matches || !temMouse.matches) return;
        const caixa = hero.getBoundingClientRect();
        luz.inclinar(
            (evento.clientX - caixa.left) / caixa.width - 0.5,
            (evento.clientY - caixa.top) / caixa.height - 0.5,
        );
    });
    hero.addEventListener('pointerleave', () => luz.inclinar(0, 0));
} else {
    canvas.hidden = true;
}

const botaoPersiana = document.getElementById('persiana');
let aberta = true;
botaoPersiana.hidden = false;
botaoPersiana.addEventListener('click', () => {
    aberta = !aberta;
    luz?.abrir(aberta);
    hero.classList.toggle('persiana-fechada', !aberta);
    botaoPersiana.textContent = aberta ? 'Fechar a persiana' : 'Abrir a persiana';
});

// ---------- desligar o CSS da página ----------

const botaoCss = document.getElementById('alternar-css');
let cssLigado = true;
botaoCss.hidden = false;
botaoCss.addEventListener('click', () => {
    cssLigado = !cssLigado;
    for (const folha of document.styleSheets) folha.disabled = !cssLigado;
    // sem isso alguns navegadores mantêm o fundo escuro da página
    document.documentElement.style.cssText = cssLigado ? '' : 'background: #fff; color: #000; color-scheme: light';
    canvas.style.display = cssLigado ? '' : 'none';
    botaoCss.textContent = cssLigado ? 'Desligar o CSS' : 'Ligar o CSS de novo';
    // a página muda de altura agora e de novo quando as imagens que faltam
    // carregam: mantém o botão à vista para dar para voltar
    const mostrarBotao = () => botaoCss.scrollIntoView({ block: 'center', behavior: 'instant' });
    mostrarBotao();
    for (const imagem of document.images) {
        if (imagem.complete && imagem.naturalWidth) continue;
        imagem.addEventListener('load', mostrarBotao, { once: true });
        imagem.loading = 'eager';
    }
});
