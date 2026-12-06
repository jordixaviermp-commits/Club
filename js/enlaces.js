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
    texto: 'Disfruta de todos los beneficios de ser miembro del Club Ciclista Monzón:',
    lista: [
      'Comunidad: forma parte de una familia de más de 150 ciclistas apasionados.',
      'Salidas organizadas: acceso a todas las salidas grupales semanales del club.',
      'Competición: participa en carreras regionales y nacionales con los colores del club.',
      'Equipación oficial del club.',
    ],
    // los importes y los requisitos pueden cambiar: la web del club manda
    pie: 'Cuota del primer año según la web: 50 € (20 € de cuota anual + 30 € de matrícula). El alta se pide con un formulario (datos personales, DNI/NIE, foto carnet y datos bancarios) y se confirma por email cuando se paga la cuota. Si eres menor de 18 años, hace falta la autorización firmada de tu padre, madre o tutor.',
    boton: 'Hacerme socio',
    href: 'https://www.clubciclistamonzon.com/hazte-socio/',
  },
];
