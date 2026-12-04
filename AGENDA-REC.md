# Agenda REC: gravador local (protótipo)

Cópia independente de Domingodecafe/Agenda, main, revisão d4051cc283bda20674e9e579bdfadc24f8feaf3c. Sem dados, histórico ou remoto Git vinculado à Agenda Original.

1. No PC, clique duas vezes em Abrir Agenda REC.cmd. O endereço é http://127.0.0.1:8785/. Não abra index.html diretamente. No celular é preciso usar HTTPS em origem diferente da Agenda Original.
2. Crie e salve um atendimento fictício. Abra o atendimento e clique em **Gravar áudio**.
3. Marque a confirmação de teste, conceda acesso ao microfone, grave, pause/retome e encerre.
4. Ouça ou baixe o MP3 mono, guardado no navegador. Voz nítida (padrão): 96 kbps a 44,1 kHz, cerca de 36 MB em 50 minutos. Compacto: 48 kbps a 24 kHz, cerca de 18 MB em 50 minutos. A captação aplica um filtro para ruídos graves e pede redução de ruído. Realçar vozes baixas vem marcado: ganho local adaptativo, sem ganho muito perto do silêncio, e limitador de picos. Desmarque se o ambiente ficar ruidoso ou se preferir o controle de ganho do navegador. Este recurso não recupera vozes que o microfone não captou. Nome: data do atendimento salvo e nome, por exemplo `2026-12-04 - Paciente Fictício.mp3`.
5. Use **Compartilhar MP3** se o Android oferecer o Drive; caso contrário, baixe e faça o envio manual. Nenhum envio automático. Em Áudios, no topo da Agenda, é possível localizar gravações mesmo após excluir o agendamento. No Windows, confira o nome e a duração.
6. Use apenas dados fictícios. Esta pasta de código fica no OneDrive; não guarde áudios nela.

Mantenha a tela ligada e o app em primeiro plano. Em caso de saída em segundo plano ou interrupção detectada, o app tenta finalizar o que recebeu. O gravador guarda trechos MP3 durante a captura, a cada ~4 segundos em condições normais, e ao pausar. Após fechamento brusco, reabra **Áudios** ou o atendimento: o trecho confirmado fica marcado como interrompido, com opção de ouvir e baixar. O último trecho, ainda não confirmado, pode se perder. A gravação seguinte é um novo arquivo. Falta de espaço interrompe a gravação e preserva o que já foi confirmado. Áudios no navegador podem sumir ao limpar dados do site. A captação usa apenas o microfone, não o áudio interno de chamadas. Teste Android, instalação simultânea e Drive antes de qualquer uso real.

MP3: lamejs 1.2.1, sem alterações, LGPL-3.0 (LAME-LICENSE.txt). Código-fonte: https://www.npmjs.com/package/lamejs/v/1.2.1 e https://github.com/zhuker/lamejs. A biblioteca permanece em arquivo próprio e substituível.
