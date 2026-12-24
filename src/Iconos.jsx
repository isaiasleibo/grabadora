/** Los íconos de la app: llenos, como los de iOS. Toman el color del texto. */
const Svg = ({ children, ...p }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...p}>
    {children}
  </svg>
);
const linea = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' };

export const IconoMic = () => (
  <Svg>
    <rect x="8.4" y="1.8" width="7.2" height="12.4" rx="3.6" />
    <path d="M5.5 9.6A1.4 1.4 0 0 1 6.9 11a5.1 5.1 0 0 0 10.2 0 1.4 1.4 0 0 1 2.8 0 7.9 7.9 0 0 1-6.5 7.8v1.6h2a1.4 1.4 0 0 1 0 2.8H8.6a1.4 1.4 0 0 1 0-2.8h2v-1.6A7.9 7.9 0 0 1 4.1 11a1.4 1.4 0 0 1 1.4-1.4z" />
  </Svg>
);

export const IconoOnda = () => (
  <Svg {...linea} strokeWidth={2.4}>
    <path d="M3.5 10v4M7.75 6.5v11M12 3.5v17M16.25 7.5v9M20.5 10v4" />
  </Svg>
);

export const IconoEngranaje = () => (
  <Svg>
    <path
      fillRule="evenodd"
      d="M19.28 9.81l2.64-.19v4.76l-2.64-.19-.58 1.4 2 1.74-3.37 3.37-1.74-2-1.4.58.19 2.64H9.62l.19-2.64-1.4-.58-1.74 2-3.37-3.37 2-1.74-.58-1.4-2.64.19V9.62l2.64.19.58-1.4-2-1.74L6.67 3.3l1.74 2 1.4-.58-.19-2.64h4.76l-.19 2.64 1.4.58 1.74-2 3.37 3.37-2 1.74zM12 8.4a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2z"
    />
  </Svg>
);

/** Con tilde si está todo; con un signo si falta algo. */
export const IconoEscudo = ({ ok }) => (
  <Svg>
    <path
      fillRule="evenodd"
      d={`M12 1.8l8.3 3.2v6.1c0 5-3.4 9.3-8.3 11.1-4.9-1.8-8.3-6.1-8.3-11.1V5z${
        ok
          ? 'M16.9 8.6a1.2 1.2 0 0 0-1.7 0l-4.4 4.5-1.9-1.9a1.2 1.2 0 0 0-1.7 1.7l2.8 2.8a1.2 1.2 0 0 0 1.7 0l5.2-5.4a1.2 1.2 0 0 0 0-1.7z'
          : 'M12 6.6a1.3 1.3 0 0 0-1.3 1.3v4a1.3 1.3 0 0 0 2.6 0v-4A1.3 1.3 0 0 0 12 6.6zM12 14.4a1.45 1.45 0 1 0 0 2.9 1.45 1.45 0 0 0 0-2.9z'
      }`}
    />
  </Svg>
);

export const IconoPlay = () => (
  <Svg>
    <path d="M7 4.6v14.8a1.5 1.5 0 0 0 2.3 1.27l11.6-7.4a1.5 1.5 0 0 0 0-2.54L9.3 3.33A1.5 1.5 0 0 0 7 4.6z" />
  </Svg>
);

export const IconoPausa = () => (
  <Svg>
    <rect x="5.6" y="4" width="4.6" height="16" rx="1.5" />
    <rect x="13.8" y="4" width="4.6" height="16" rx="1.5" />
  </Svg>
);

/** La flecha circular con el 15 adentro; hacia atrás es la misma, espejada (el número no). */
export const IconoSaltar = ({ atras }) => (
  <Svg>
    <g transform={atras ? 'translate(24 0) scale(-1 1)' : undefined}>
      <path d="M12 4.2a8.4 8.4 0 1 0 8.4 8.4" {...linea} strokeWidth={1.7} />
      <path d="M11.4 1v6.4l4.7-3.2z" />
    </g>
    <text x="12" y="15.4" textAnchor="middle" fontSize="7.6" fontWeight="700">
      15
    </text>
  </Svg>
);

export const IconoIr = () => (
  <Svg {...linea} strokeWidth={2.4}>
    <path d="M9 5.5l6.5 6.5L9 18.5" />
  </Svg>
);

export const IconoVolver = () => (
  <Svg {...linea} strokeWidth={2.4}>
    <path d="M15 5.5L8.5 12l6.5 6.5" />
  </Svg>
);

export const IconoCerrar = () => (
  <Svg {...linea} strokeWidth={2.4}>
    <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
  </Svg>
);

export const IconoTilde = () => (
  <Svg {...linea} strokeWidth={2.6}>
    <path d="M5 12.5l4.6 4.6L19 7.4" />
  </Svg>
);

export const IconoCompartir = () => (
  <Svg {...linea}>
    <path d="M12 15V3M7.5 7L12 2.6 16.5 7M8 10.5H6.5a2 2 0 0 0-2 2V19a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-6.5a2 2 0 0 0-2-2H16" />
  </Svg>
);

export const IconoMusica = () => (
  <Svg>
    <path d="M20 3.2v12.4a3.4 3.4 0 1 1-2.2-3.2V7.1L10 8.8v8.8a3.4 3.4 0 1 1-2.2-3.2V5.6a1.4 1.4 0 0 1 1.1-1.4l9.4-2a1.4 1.4 0 0 1 1.7 1z" />
  </Svg>
);

export const IconoInfo = () => (
  <Svg>
    <path
      fillRule="evenodd"
      d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 4.4a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zm-1.2 5.2a1.2 1.2 0 0 1 2.4 0v5a1.2 1.2 0 0 1-2.4 0z"
    />
  </Svg>
);

export const IconoTacho = () => (
  <Svg {...linea} strokeWidth={1.9}>
    <path d="M4 6.5h16M9 6.2V4.6a1.6 1.6 0 0 1 1.6-1.6h2.8A1.6 1.6 0 0 1 15 4.6v1.6M6 6.5l.9 12.7A2 2 0 0 0 8.9 21h6.2a2 2 0 0 0 2-1.8L18 6.5M10 10.5v6M14 10.5v6" />
  </Svg>
);

export const IconoNota = () => (
  <Svg>
    <path
      fillRule="evenodd"
      d="M6.5 2h7.2L19.5 7.8v11.7a2.5 2.5 0 0 1-2.5 2.5H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2zM8.6 11a1 1 0 0 0 0 2h6.3a1 1 0 0 0 0-2zm0 4a1 1 0 0 0 0 2h4.3a1 1 0 0 0 0-2z"
    />
  </Svg>
);

export const IconoTelefono = () => (
  <Svg>
    <path fillRule="evenodd" d="M8 1.5h8A2.5 2.5 0 0 1 18.5 4v16a2.5 2.5 0 0 1-2.5 2.5H8A2.5 2.5 0 0 1 5.5 20V4A2.5 2.5 0 0 1 8 1.5zM8 4.5V17h8V4.5zm4 13.9a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4z" />
  </Svg>
);

export const IconoAviso = () => (
  <Svg>
    <path
      fillRule="evenodd"
      d="M10 3.4a2.3 2.3 0 0 1 4 0l8 14a2.3 2.3 0 0 1-2 3.4H4a2.3 2.3 0 0 1-2-3.4zM12 8a1.2 1.2 0 0 0-1.2 1.2v4.2a1.2 1.2 0 0 0 2.4 0V9.2A1.2 1.2 0 0 0 12 8zm0 7.6a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z"
    />
  </Svg>
);

export const IconoCampana = () => (
  <Svg>
    <path d="M12 2a6.8 6.8 0 0 0-6.8 6.8v4.1l-1.6 2.7A1.5 1.5 0 0 0 4.9 17.9h14.2a1.5 1.5 0 0 0 1.3-2.3l-1.6-2.7V8.8A6.8 6.8 0 0 0 12 2zM9.2 19.5a2.9 2.9 0 0 0 5.6 0z" />
  </Svg>
);

export const IconoDisco = () => (
  <Svg>
    <path
      fillRule="evenodd"
      d="M6.4 4h11.2a2 2 0 0 1 1.9 1.4l2.3 7.2H2.2l2.3-7.2A2 2 0 0 1 6.4 4zM2 14.4h20v3.4a2.2 2.2 0 0 1-2.2 2.2H4.2A2.2 2.2 0 0 1 2 17.8zm15.6 1.7a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4z"
    />
  </Svg>
);
