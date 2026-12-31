# TuxVolt: como é feito

[English](TECHNOLOGY.md) · [Voltar ao README](README.pt-BR.md)

O TuxVolt é uma central de hardware para Linux que desenha em 3D o computador em que roda, com as peças reais na cor da temperatura delas. A parte difícil é a variedade: cada fabricante, driver e serviço do sistema expõe o hardware de um jeito. O programa precisa descobrir o que existe, ler sem interferir e alterar sem rodar como root.

Este documento descreve a versão 0.2.12.

## Stack

| Camada | Tecnologia | Por que foi escolhida |
|---|---|---|
| Programa | Python 3.10 ou mais novo e PyGObject | Acesso direto aos arquivos do kernel e ao D-Bus, sem etapa de compilação |
| Janela | GTK 3 e WebKitGTK | Usa o motor web que a distribuição já oferece, em vez de levar um junto |
| 3D | WebGL com three.js (revisão 180) e shaders GLSL | O holograma precisa de efeitos próprios de luz, calor e revelação |
| Interface | HTML, CSS e módulos JavaScript, sem framework | Os mesmos arquivos rodam no programa e no site |
| Leituras | `/proc`, `/sys`, hwmon, DRM e NVML (por ctypes) | São as fontes do kernel e do driver da NVIDIA |
| Controles | D-Bus: power-profiles-daemon ou tuned, UPower, PowerStation, Handheld Daemon, InputPlumber, asusd | Cada serviço já decide quem pode alterar o quê |
| Firmware e discos | fwupd (LVFS), firmware-attributes e UDisks2 | Interfaces padronizadas, válidas para vários fabricantes |
| HUD | Cairo, Pango, layer-shell e MangoHud | Um painel sobre as janelas e a taxa de quadros dentro dos jogos |
| Permissões | polkit e uma regra do udev | Senha só onde é necessária; acesso aos dispositivos só para quem está no computador |
| Serviços | Temporizadores e unidades do systemd do usuário | Atualização e troca de botões sem um serviço permanente de root |

## Arquitetura

```mermaid
flowchart LR
  KERNEL["/proc, /sys, hwmon, DRM"] --> READERS["Leitores (hardware/)"]
  NVML["NVML (NVIDIA)"] --> READERS
  READERS --> SAMPLER["Amostrador, em uma thread"]
  SAMPLER --> APP["Aplicativo GTK"]
  SAMPLER --> HUD["HUD, processo separado"]
  APP <-->|"mensagens JSON"| PAGE["Página no WebKitGTK"]
  PAGE --> SCENE["Cena 3D: three.js e GLSL"]
  APP --> CONTROLS["Controles"]
  CONTROLS --> DBUS["Serviços do sistema (D-Bus)"]
  CONTROLS --> HELPER["Auxiliar (polkit)"]
  APP --> RULES["Automações"]
  RULES --> DBUS
```

Ler e alterar são partes separadas. Os módulos em [`hardware/`](tuxvolt/hardware/) apenas leem, não precisam de root e nada sabem sobre janelas. O [amostrador](tuxvolt/sampler.py) os chama a cada ciclo, fora da thread principal, e entrega o resultado à janela. As alterações passam por [`controls.py`](tuxvolt/controls.py) e módulos irmãos, que pedem aos serviços do sistema e leem o valor de novo.

A página é carregada por um esquema de endereço que só existe dentro da janela; por isso não há servidor local. Ela troca mensagens JSON com o Python. O HUD, as automações e o serviço dos botões são modos separados do mesmo programa e funcionam com a janela fechada.

## Decisões de engenharia

**1. Um monitor que não acorda o que mede.**
Problema: perguntar o estado de uma placa de vídeo dedicada a acorda e gasta bateria. Solução: [`graphics.py`](tuxvolt/hardware/graphics.py) lê antes o estado de energia publicado pelo kernel. Uma placa adormecida não é consultada. Uma placa NVIDIA ociosa, que pode dormir, tem a biblioteca fechada após cinco leituras, por 25 segundos. Consequência: a placa pode voltar a dormir com o programa aberto.

**2. Computadores falsos feitos de arquivos.**
Problema: não é possível ter todas as máquinas. Solução: cada leitor recebe um objeto [`Files`](tuxvolt/hardware/__init__.py) com uma pasta raiz. Os testes o apontam para uma árvore artificial de `/proc` e `/sys`, produzida por [`tests/fake.py`](tests/fake.py). Consequência: a descoberta e as leituras são testadas sem hardware, e o programa inteiro abre como outro computador com `python3 -m tests.fake desktop`.

**3. Uma alteração só vale depois de lida de volta.**
Problema: um serviço pode aceitar um valor que o firmware ignora ou corta. Solução: os controles conferem os limites antes e leem o valor de novo depois de gravar. Em [`powerstation.py`](tuxvolt/powerstation.py), o máximo declarado pelo firmware prevalece sobre o declarado pelo serviço. Consequência: a interface mostra o valor em vigor e avisa quando a alteração não foi aceita.

**4. O 3D se adapta à placa de vídeo.**
Problema: a mesma cena roda em um computador de jogos e em um portátil. Solução: a página mede o tempo entre os quadros. Quando ele permanece alto, [`scene.js`](tuxvolt/web/scene.js) reduz a resolução e depois retira o brilho e a suavização; a qualidade volta quando há folga. Na bateria ou sem foco, desenha com metade da frequência. Consequência: a pessoa não precisa escolher ajustes gráficos.

**5. Dois medidores que nunca se sobrepõem.**
Problema: só algo dentro do jogo conhece a taxa de quadros dele, mas fora do jogo é preciso um painel. Solução: [`hud.py`](tuxvolt/hud.py) desenha um painel layer-shell que deixa os cliques passarem, e grava um arquivo próprio do MangoHud com a mesma aparência. Ao detectar um jogo desenhado pelo MangoHud, o painel sai da frente. Consequência: a aparência é contínua, e o arquivo de MangoHud da pessoa não é alterado.

**6. Troca de botões que convive com outros programas.**
Problema: o Steam e outros programas carregam o próprio perfil de controle e apagam as trocas. Solução: [`buttons.py`](tuxvolt/buttons.py) guarda só as diferenças e as aplica sobre o perfil em uso. Um serviço do usuário acompanha as mudanças de perfil e as aplica de novo, com limite de tentativas por minuto. Consequência: o perfil original pode ser restaurado, e dois programas não disputam para sempre.

**7. Atualização sem a janela aberta.**
Problema: quem só usa o HUD raramente abre a janela e ficava em uma versão antiga. Solução: desde a 0.2.11, [`update.py`](tuxvolt/update.py) cria um temporizador do systemd do usuário, de hora em hora, com atraso aleatório. Uma cópia na pasta pessoal é trocada por inteiro. Um pacote gera apenas um aviso, uma vez por versão, porque a instalação precisa da senha. Consequência: o HUD e as automações percebem os arquivos novos e reiniciam sozinhos. Desligar as atualizações também desativa o temporizador.

## Números

Medidos no repositório, na versão 0.2.12.

| O que foi contado | Valor |
|---|---|
| Módulos Python em `tuxvolt/` | 45 |
| Linhas de Python em `tuxvolt/` | 5.455 |
| Linhas próprias de JavaScript em `tuxvolt/web/` (sem o three.js) | 2.737 |
| Materiais com shader criados em `scene.js` e `gear3d.js` | 16 |
| Testes automatizados executados por `make check` | 68 |
| Idiomas da interface | 18 |
| Textos da interface em cada idioma | 652 |

## Qualidade e publicação

- Os testes cobrem leituras, formatos de computador, controles, automações, HUD, curvas de ventoinha, protocolo de mouse e atualização. O hardware é simulado.
- A CI os executa em contêineres de Debian 12 e 13, Ubuntu 22.04 e 24.04 e do Fedora atual.
- Uma tag de versão gera os pacotes deb e rpm e os publica com `SHA256SUMS`. Há também um PKGBUILD.
- Versões marcadas como de teste no changelog são publicadas como pré-lançamento. Elas só chegam a quem as pediu.
- Todo pacote baixado pelo atualizador fica na memória, tem limite de tamanho e é comparado com o SHA-256 publicado antes de chegar ao disco.
- O que foi testado em máquinas reais está em [TESTED.md](docs/TESTED.md), separado do que foi apenas simulado.

## Privacidade e segurança

- Não há telemetria nem conta. Os ajustes e a saúde diária da bateria ficam na pasta do usuário.
- O programa acessa a internet para procurar as próprias atualizações no GitHub, o que pode ser desligado. A página ROG Gear Link, da ASUS, só é aberta quando a pessoa pede, para um teclado compatível.
- A janela roda como o usuário. A página principal tem uma Content Security Policy e não navega para fora do programa. A página da ASUS fica em uma visualização separada, limitada a uma lista de endereços e a dispositivos da ASUS.
- O [auxiliar de atualização](data/install-update.in) roda pelo polkit, sempre pede a senha de administrador e recebe apenas um número de versão. Ele recusa versões que não sejam mais novas.
- O [auxiliar de ajustes](tuxvolt/asus_helper.py) também passa pelo polkit. Ele aceita uma lista fechada de ações e confere cada valor de novo com o que o kernel oferece.
- Algumas funções de portáteis usam `sudo` somente onde o sistema já o permite sem senha. Caso contrário, essas funções ficam indisponíveis.
- A [regra do udev](data/70-tuxvolt-gear.rules) abrange dois dispositivos da ASUS, pelos identificadores deles, e só para quem está no computador.
- Só processos do mesmo usuário podem ser encerrados. O momento de início é conferido, para que um número de processo reutilizado não atinja outro programa.

## Limites conhecidos

- Os testes reais se concentram em um Lenovo Legion Go. Calibração, botões trocados dentro de um jogo, máquinas ASUS com Linux e placas AMD e Intel fora de simulações constam como não testados em [TESTED.md](docs/TESTED.md).
- Só alguns modelos são desenhados como são. Os outros recebem a forma geral do tipo deles.
- O que pode ser alterado depende do kernel, do firmware e dos serviços instalados.
- A troca de botões precisa do InputPlumber e do PyYAML. A taxa de quadros nos jogos precisa do MangoHud.
- Em sistemas baseados em OSTree, o pacote atualizado passa a valer depois de reiniciar.
- Os pacotes não têm assinatura própria; a integridade é conferida por SHA-256.

## Licença e créditos

- TuxVolt: [GPL-3.0-or-later](LICENSE).
- [three.js](https://threejs.org), distribuído com o programa: [MIT](tuxvolt/web/vendor/LICENSE).
- Fonte Saira, distribuída com o programa: [SIL Open Font License 1.1](tuxvolt/web/saira-OFL.txt).
- O G-Helper (GPL, conforme anotado no código) documenta as mensagens dos mouses da ASUS, e o libratbag, os dados dos modelos. O InputPlumber documenta o relatório dos controles do Legion Go.
- GTK, WebKitGTK, PyGObject, PyYAML, MangoHud e os serviços do sistema são usados a partir do sistema e não são distribuídos com o projeto.

Projeto independente, sem vínculo com fabricantes.
