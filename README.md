# Agenda REC

Agenda REC 13, independente da Agenda Original. Grave, recupere e exporte áudio em MP3, sem envio automático.

- **Windows:** abra **Abrir Agenda REC.cmd** ou rode `node servir-rec.cjs` e acesse http://127.0.0.1:8785/.
- **Android:** abra https://domingodecafe.github.io/REC-agenda/ no Chrome, permita o microfone ao gravar e, se desejar, instale pelo menu do navegador. O endereço local do Windows não funciona no celular.
- **Áudio:** MP3 mono de 96 kbps a 44,1 kHz, com realce de vozes baixas. Cerca de 36 MB em 50 minutos; limite de 90 minutos por gravação.
- **Drive:** toque em Compartilhar MP3, escolha Google Drive e selecione a pasta [Relatorios Clientes](https://drive.google.com/drive/folders/1P1UpUog4jpmXGtDUmjR4f2u7LJFV_kkR). Se o compartilhamento não estiver disponível, baixe o MP3 e faça o upload pelo Drive. A Agenda não escolhe a pasta nem confirma a conclusão do upload; a cópia local é mantida.
- **Dados por aparelho:** agenda e áudios ficam no navegador. Os registros do PC não são sincronizados com o celular. O banco, as chaves locais, a identificação do aplicativo e o cache da REC têm nomes próprios; o GitHub Pages compartilha a origem com outros projetos do mesmo proprietário.
- **Testes:** use apenas dados fictícios. Rode `node test-quiet.cjs` e `node test-rec.cjs` (este último requer Playwright e Chromium). Veja [o roteiro de testes e exportação](AGENDA-REC.md).
- **Privacidade:** não envie ao repositório áudio, exportações ou informações de pacientes.

## Biblioteca MP3

Este projeto usa o [LAME](https://lame.sourceforge.io/) por meio de [lamejs 1.2.1](https://www.npmjs.com/package/lamejs/v/1.2.1). A biblioteca é usada sem alterações e mantida em um arquivo separado e substituível. [Código-fonte da versão](https://registry.npmjs.org/lamejs/-/lamejs-1.2.1.tgz), [aviso original](LAME-LICENSE.txt), [LGPL 3.0](licenses/lgpl-3.0.txt) e [GPL 3.0](licenses/gpl-3.0.txt) que ela complementa.
