# Agenda REC 12: envio automático ao Drive

A Agenda REC continua independente da Agenda Original. Ela não grava por horário:
abra um atendimento salvo e toque em **Iniciar e gravar**, após confirmar que
a gravação pode começar. O áudio é salvo em MP3 no aparelho.

## Ativar antes do primeiro teste

1. Use um **endereço HTTPS exclusivo da Agenda REC** (origem diferente da
   Agenda Original e de outros sites). O endereço compartilhado em
   github.io mantém apenas o fluxo manual; localhost funciona para teste
   no PC. Mudar de endereço não carrega os dados e áudios locais do endereço
   anterior. Exporte o que precisar antes de migrar e não desinstale a Original.
2. No Google Cloud, use um projeto administrado por quem controla a conta do
   Drive. Ative **Google Drive API** e **Google Picker API**. Configure a
   tela de consentimento para a conta de teste. Crie um cliente OAuth do
   tipo **Aplicativo da Web** e inclua a origem exata da REC nas origens
   JavaScript autorizadas. Crie uma chave de navegador restrita ao Picker,
   ao site da REC e aos domínios do Google Picker conforme a documentação.
   Para piloto no Windows, cadastre também http://127.0.0.1:8785, se aceito
   pela configuração local. Não use segredo de cliente no navegador.
3. Em **Áudios > Envio automático ao Google Drive**, informe o ID público
   do cliente Web, número do projeto e chave de navegador. Toque em
   **Configurar Google Drive** e depois em **Autorizar e escolher pasta**.
   Entre na conta dona da pasta e selecione **Relatorios Clientes**.
   A REC rejeita qualquer outra pasta e não envia se a pasta for
   compartilhada, não pertencer à conta ou não aceitar novos arquivos.
   A permissão solicitada é drive.file, não acesso ao Drive inteiro.
4. Grave um atendimento de teste com nome e voz fictícios. Verifique
   **Enviar este MP3 ao Drive ao encerrar** e toque em **Encerrar**.
   Confira **Enviado ao Drive**, a pasta, o nome, a duração e a reprodução
   do MP3 no celular e no PC. O status só aparece quando o Drive confirma
   o arquivo esperado e seu tamanho, tipo e destino. O arquivo local permanece.
5. Ligue o modo avião antes de encerrar outra gravação. Verifique
   **Envio pendente** e a reprodução local. Volte à rede e confira a
   retomada. Se fechar/recarregar a Agenda ou a autorização expirar,
   toque em **Reconectar Google Drive**: o token não é salvo no aparelho.
   Use **Tentar enviar pendentes** se necessário. Não depende de PC
   ligado e não promete envio com o app fechado.
6. Confira também uma sessão longa e uma interrupção real no Android.
   Gravações antigas, incompletas ou recuperadas não entram na fila
   automática: ouça e use o compartilhamento manual se desejar enviá-las.
   Desativar o envio pausa os pendentes e não remove arquivos de lugar nenhum.
   Confirme quem pode acessar a pasta e só use áudio real após o piloto.

Nenhum áudio ou configuração da conta fica no repositório. A transferência
vai do navegador da REC diretamente para o Google Drive. A fila e as cópias
locais ficam no navegador; limpar os dados do site remove esse armazenamento.
O recurso não inicia transcrição ou relatórios.

Referências:
- [Configurar o Google Picker](https://developers.google.com/workspace/drive/picker/guides/web-picker?hl=pt)
- [Escopos do Google Drive](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)
- [Envio retomável e prevenção de duplicatas](https://developers.google.com/workspace/drive/api/guides/manage-uploads?hl=pt-br)
