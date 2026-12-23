import escura from '../assets/ampulheta-escuro.webp';
import clara from '../assets/ampulheta-claro.webp';
import escuraP from '../assets/ampulheta-p-escuro.webp';
import claraP from '../assets/ampulheta-p-claro.webp';

// Marca do app: a ampulheta de vidro. O ponto de luz é o começo; o que passa por ele vira o que já foi construído.
// Duas imagens: no tema claro o contorno do vidro é azul, porque a linha branca sumiria.
// "animada" = as luzes se acendem ao aparecer.
export function Marca({ className = '', animada = false }: { className?: string; animada?: boolean }) {
  const [e, c, w, h] = animada ? [escura, clara, 197, 320] : [escuraP, claraP, 79, 128];
  const cls = `${animada ? 'ligar' : ''} ${className}`;
  return (
    <>
      <img src={e} width={w} height={h} alt="" loading="lazy" className={`so-escuro ${cls}`} />
      <img src={c} width={w} height={h} alt="" loading="lazy" className={`so-claro ${cls}`} />
    </>
  );
}
