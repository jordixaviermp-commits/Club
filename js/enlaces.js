// Enlaces del club que aparecen en la pestaña «Contrato» de cada corredor (formularios, pedidos…).
// Para añadir otro o cambiar uno (por ejemplo, un formulario nuevo cada temporada): edita esta lista y sube el archivo.
// Importante: este archivo es público (la app se publica en GitHub Pages). Pon solo enlaces pensados para compartir con los corredores
// y quita de ellos lo que no hace falta (en los de Google Forms, los parámetros «?usp=sharing&ouid=…», que incluyen un identificador de la cuenta de quien lo creó).
export const ENLACES_CONTRATO = [
  {
    // ropa: true → solo sale si «Mi ropa» aún no está activada en la base de datos (cuando lo está, el pedido se hace dentro de la app)
    ropa: true,
    icono: '👕',
    titulo: 'Pedido de ropa del club',
    texto: 'Formulario para pedir la equipación del club.',
    boton: 'Pedir ropa del club',
    href: 'https://docs.google.com/forms/d/e/1FAIpQLScTPkYkF04lv5wwHDTUpEFIqzXpRi3f2orhJntCJpkEFRQDTw/viewform',
  },
  {
    icono: 'users',   // nombre de un icono de la app (o un emoji)
    titulo: 'Hazte socio del club',
    texto: 'En la web del Club Ciclista Monzón tienes cómo hacerte socio: los datos que piden y cómo se tramita. Al pulsar el botón se abre esa página.',
    boton: 'Hacerme socio',
    href: 'https://www.clubciclistamonzon.com/hazte-socio/',
  },
];
