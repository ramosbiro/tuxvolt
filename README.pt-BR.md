# TuxVolt

**Veja o seu computador Linux por dentro, ao vivo.** [Site, com o programa rodando na página](https://ramosbiro.github.io/tuxvolt/?lang=pt) · [Baixar](https://github.com/ramosbiro/tuxvolt/releases/latest) · [English](README.md)

![Um Lenovo Legion Go desenhado a traço, com as peças aparecendo por dentro e as leituras em volta](docs/shots/machine.webp)

O TuxVolt é uma central de hardware para Linux. Ele desenha em 3D a máquina em que está rodando, com as peças que ela tem de verdade, no lugar em que ficam, na cor da temperatura real, e muda o que o fabricante deixa mudar. Arraste para girar, toque numa peça e a câmera mergulha nela.

- **O seu aparelho, de verdade.** Um Lenovo Legion Go é desenhado pelas medidas oficiais, de frente e de costas: controles, gatilhos, botões de trás, a roda e a ventoinha, com as peças aparecendo por dentro. Os outros computadores ganham o formato do tipo deles, descoberto sozinho: 2 em 1, notebook, desktop, full tower, mini PC, tudo em um ou portátil de jogos.
- **Todo o desempenho num lugar só**: limite de potência (TDP), reforço com o total aceso watt a watt, perfil de energia, limite de temperatura, Turbo, SMT, clock fixo da placa de vídeo, limite de FPS, tearing e baixa latência, pelo PowerStation, pelo Handheld Daemon, pelo firmware e pelo Steam. Os limites vêm do firmware e cada mudança é lida de volta.
- **Controles**: teste de cada botão, analógico, gatilho e giroscópio, calibração e troca do que cada botão faz (InputPlumber), com onde está cada lado e a bateria de cada um.
- **Bateria, BIOS e firmware**: como a bateria carrega e até onde, a saúde dela dia a dia, a página da BIOS, atualizações de firmware pelo LVFS, o desgaste dos discos e as baterias de mouse, fone e controle.
- **ASUS**: modos de desempenho, curvas de ventoinha, luz do teclado e Aura, pelo asusd ou pelo kernel.
- **HUD por cima de tudo**: só FPS, uma linha, uma coluna de números ou tudo com gráficos e cada núcleo, no canto, nas cores, na opacidade e no tamanho que você escolher, por cima de todas as janelas e dos jogos em tela cheia; nos jogos o MangoHud põe o FPS com a mesma aparência.
- **Automações**: o perfil de energia segue o carregador e os jogos; a tela baixa a taxa de atualização na bateria.
- **Tudo medido**: cada núcleo do processador, placa de vídeo (NVIDIA, AMD, Intel), memória e quem usa, discos, ventoinhas, bateria, rede, processos e todo sensor que o kernel publica.
- **Toque e controle em tudo**, também no modo game do Steam, a 60 quadros por segundo num portátil. Cores, degradês e fundos próprios. Em 18 idiomas.
- **Educado**: a placa de vídeo que dorme para poupar bateria continua dormindo, ele mostra quanto ele próprio gasta e não envia nada a lugar nenhum. Usa só o que o Linux já oferece; o que precisa de administrador pede a senha pelo próprio sistema (polkit), ou usa o `sudo` só onde ele não pede senha.


<p><img src="docs/shots/legion.webp" width="49%" alt="O Legion Go de costas"> <img src="docs/shots/cpu.webp" width="49%" alt="A página do processador: TDP, reforço e o total watt a watt"> <img src="docs/shots/controllers.webp" width="49%" alt="O teste dos controles"> <img src="docs/shots/controls.webp" width="49%" alt="A página da BIOS"></p>

## Instalar

Baixe o pacote na [versão mais recente](https://github.com/ramosbiro/tuxvolt/releases/latest).

| Sistema | Comando |
|---|---|
| Debian, Ubuntu, Mint, Pop!_OS | `sudo apt install ./tuxvolt_*_all.deb` |
| Fedora, Nobara | `sudo dnf install ./tuxvolt-*.noarch.rpm` |
| Bazzite, Silverblue, Kinoite | `sudo rpm-ostree install ./tuxvolt-*.noarch.rpm` e reinicie |
| openSUSE | `sudo zypper install --allow-unsigned-rpm ./tuxvolt-*.noarch.rpm` |
| Arch, CachyOS | `makepkg -si` com [este PKGBUILD](packaging/PKGBUILD) |
| Sem mexer no sistema | `make install-user` na pasta do código |

Ele procura versões novas sozinho e instala com a sua permissão.

## Para onde vai

| Etapa | O quê | Situação |
|---|---|---|
| 1 | Leituras e os controles que o Linux oferece, em qualquer PC | **0.1.0** |
| 2 | Portáteis de jogos: TDP, controles, o Legion Go desenhado como é | **0.2.0**, testado num Legion Go |
| 3 | ASUS: modos, curvas de ventoinha, teclado e luzes Aura | Na 0.2.0, esperando um ASUS de verdade com Linux |
| 4 | Modos automáticos: por fonte de energia, por jogo | **0.2.0** |
| 5 | Placas de vídeo: troca e limites | Planejado |
| 6 | MSI, Gigabyte, Dell, HP e mais aparelhos desenhados como são | Planejado, com a ajuda de quem tiver |

[O que já foi testado, e onde](docs/TESTED.md). Se rodar no seu computador, ou não rodar, [conte para nós](https://github.com/ramosbiro/tuxvolt/issues/new/choose) com a saída de `tuxvolt report`.

## Como é feito

- **Programa:** Python 3 com GTK e WebKit na janela, sem etapa de compilação.
- **Holograma:** WebGL com [three.js](https://threejs.org) e shaders GLSL.
- **Leituras:** `/proc`, `/sys`, hwmon e NVML. Os controles do Legion Go são lidos pela interface HID deles.
- **Controles:** D-Bus (power-profiles-daemon ou tuned, UPower, logind, PowerStation, Handheld Daemon, InputPlumber, asusd, fwupd, UDisks2) e os firmware-attributes do kernel.
- **Ideia central:** ler e alterar são partes separadas. Os leitores não precisam de root e aceitam um computador simulado: `python3 -m tests.fake desktop` abre um. As alterações passam pelos serviços do sistema e são lidas de volta.

Arquitetura, decisões, números e limites: **[TECNOLOGIA.md](TECNOLOGIA.md)**.

Projetos relacionados: [asusctl](https://github.com/OpenGamingCollective/asusctl), [g-helper-linux](https://github.com/utajum/g-helper-linux), [OpenRGB](https://gitlab.com/CalcProgrammer1/OpenRGB).

## Apoie
Este projeto é feito por uma pessoa só, nas horas livres, e é gratuito, sem anúncios e sem cadastro. Se ele foi útil para você, o seu apoio, de qualquer valor, ajuda a dar continuidade ao trabalho. **[Apoiar por Pix](https://ramosbiro.github.io/apoio/?lang=pt)**

Projeto independente, sem vínculo com nenhum fabricante. As marcas são de seus donos e aparecem só para dizer qual computador é qual. Oferecido sem garantia, sob a [GPL 3.0](LICENSE). Por [Leandro Ramos](https://github.com/ramosbiro).
