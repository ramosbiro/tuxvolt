# TuxVolt

**Veja o seu computador Linux por dentro, ao vivo.** [Site, com o programa rodando na página](https://ramosbiro.github.io/tuxvolt/?lang=pt) · [Baixar](https://github.com/ramosbiro/tuxvolt/releases/latest) · [English](README.md)

![Um 2 em 1 desenhado em camadas, com processador, ventoinhas, memória e bateria no lugar](docs/shots/machine.webp)

O TuxVolt desenha a máquina em que está rodando como um holograma: as peças que ela tem de verdade, no lugar em que ficam, na cor da temperatura real. Arraste para girar, toque numa peça e a câmera mergulha nela.

- **Cada núcleo é uma torre** que sobe com o uso. As ventoinhas giram na rotação medida, e a energia corre da bateria até os chips tão rápido quanto o consumo.
- **2 em 1, notebook, computador de mesa, full tower, mini PC, tudo em um e portátil de jogos:** ele descobre qual é o seu pelo que o fabricante gravou na placa, pela bateria, pela tela, pelas ventoinhas e pelos discos. Se errar, você escolhe. As cores seguem a marca. São seis paletas, com nomes de câmera térmica.
- **Tudo medido:** processador com todos os núcleos, placa de vídeo (NVIDIA, AMD, Intel), memória, discos, ventoinhas, bateria, rede, processos e todos os sensores que o kernel publica.
- **Os controles que o seu computador tem:** perfil de energia, limite de carga, luz do teclado e brilho da tela. Cada mudança é lida de volta, para confirmar que funcionou.
- **Leve e educado:** menos de meio megabyte para baixar. Uma placa de vídeo dormindo para poupar bateria continua dormindo. Na bateria ele desenha metade das vezes, e mostra quanto ele próprio gasta.
- **Nunca como administrador.** Só usa o que o Linux já oferece a quem está na frente do computador, e não envia nada a lugar nenhum.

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
| 2 | ASUS: modos de desempenho, curvas de ventoinha, teclado e luzes Aura | A seguir. Cada um só entra depois de testado em aparelho de verdade |
| 3 | Modos automáticos: por fonte de energia, por jogo | Planejado |
| 4 | Placas de vídeo: troca e limites | Planejado |
| 5 | Lenovo, MSI, Gigabyte, Dell, HP | Planejado, com a ajuda de quem tiver |

[O que já foi testado, e onde](docs/TESTED.md). É uma primeira versão: se rodar no seu computador, ou não rodar, [conte para nós](https://github.com/ramosbiro/tuxvolt/issues/new/choose).

## Como é feito

Python 3 com GTK e WebKit na janela; WebGL com [three.js](https://threejs.org) no holograma; `/proc`, `/sys`, hwmon e NVML nas leituras; D-Bus (power-profiles-daemon ou tuned, UPower, logind) nos controles. Sem etapa de compilação. `python3 -m tests.fake desktop` abre com um computador simulado.

Projetos relacionados: [asusctl](https://github.com/OpenGamingCollective/asusctl), [g-helper-linux](https://github.com/utajum/g-helper-linux), [OpenRGB](https://gitlab.com/CalcProgrammer1/OpenRGB).

Projeto independente, sem vínculo com nenhum fabricante. As marcas são de seus donos e aparecem só para dizer qual computador é qual. Oferecido sem garantia, sob a [GPL 3.0](LICENSE). Por [Leandro Ramos](https://github.com/ramosbiro).
