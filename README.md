# Agenda REC

Protótipo independente da Agenda Original. Grave, recupere e exporte áudio em MP3, sem envio automático.

- **Windows:** abra **Abrir Agenda REC.cmd** ou rode `node servir-rec.cjs` e acesse http://127.0.0.1:8785/.
- **Android:** use uma origem HTTPS separada da Agenda Original. Um endereço com o mesmo domínio e apenas outro caminho não é o isolamento usado para teste.
- **Testes:** use apenas dados fictícios. Rode `node test-quiet.cjs` e `node test-rec.cjs` (este último requer Playwright e Chromium). Veja [o roteiro de testes e exportação](AGENDA-REC.md).
- **Privacidade:** não envie ao repositório áudio, exportações ou informações de pacientes.

## Biblioteca MP3

Este projeto usa o [LAME](https://lame.sourceforge.io/) por meio de [lamejs 1.2.1](https://www.npmjs.com/package/lamejs/v/1.2.1). A biblioteca é usada sem alterações e mantida em um arquivo separado e substituível. [Código-fonte da versão](https://registry.npmjs.org/lamejs/-/lamejs-1.2.1.tgz), [aviso original](LAME-LICENSE.txt), [LGPL 3.0](licenses/lgpl-3.0.txt) e [GPL 3.0](licenses/gpl-3.0.txt) que ela complementa.
