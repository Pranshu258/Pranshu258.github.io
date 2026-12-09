export function createIntroGradient(slug) {
    let seed = 0;
    for (const character of slug) {
        seed = (Math.imul(seed, 31) + character.charCodeAt(0)) >>> 0;
    }

    const random = (min, max) => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return min + seed % (max - min + 1);
    };
    const position = () => `${random(20, 80)}% ${random(20, 80)}%`;

    return {
        '--intro-black-position': position(),
        '--intro-blue-position': position(),
        '--intro-warm-shape': `${random(28, 42)}% ${random(22, 36)}% at ${position()}`,
        '--intro-highlight-shape': `${random(16, 26)}% ${random(24, 38)}% at ${position()}`,
        '--intro-violet-position': position(),
        '--intro-base-position': position(),
        '--intro-flow-delay': `${-random(0, 23)}s`,
    };
}
