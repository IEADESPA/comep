// O leitor de QR Code de mentira (no lugar de src/telas/assembleias/LeitorQr.tsx): sem câmera, um botão que lê sempre o
// mesmo código.

import { jsx } from 'react/jsx-runtime'

const CODIGO_LIDO = 'A1'.repeat(16)

export const LeitorQr = ({ aoLer, textoDoBotao }: { aoLer: (codigo: string) => void; textoDoBotao: string }) =>
  jsx('button', { type: 'button', onClick: () => aoLer(CODIGO_LIDO), children: textoDoBotao })
