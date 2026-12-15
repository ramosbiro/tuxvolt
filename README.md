![TuxArsenal](imagens/capa.svg)

# TuxArsenal

**Central de controle para equipamentos ASUS no Linux, em código aberto.** · [English](README.en.md)

> 🚧 **Em desenvolvimento, fase inicial (dezembro de 2026).** Ainda não há versão para baixar. Esta página mostra o objetivo, o escopo e o andamento.

## Por que existe

O Armoury Crate, programa da ASUS que controla desempenho, ventoinhas, energia e iluminação, só existe para Windows. Quem usa Linux como sistema principal precisa juntar várias ferramentas e comandos. O TuxArsenal quer reunir esse controle em um só lugar, com interface gráfica completa e em português.

## O que vai fazer

| Área | Escopo planejado | Situação |
|---|---|---|
| Painel | Temperaturas, frequências, consumo, ventoinhas, memória e bateria em tempo real | Planejado |
| Desempenho | Perfis Silencioso, Equilibrado, Turbo e Manual | Planejado |
| Ventoinhas | Curvas por perfil, onde o equipamento permitir | Planejado |
| Energia | Limites de potência da CPU e da GPU, limite de carga da bateria | Planejado |
| GPU | Modos da placa de vídeo e troca entre integrada e dedicada | Planejado |
| Iluminação | Teclado, barras de luz e acessórios, com sincronização | Planejado |
| Periféricos | Teclados e mouses ASUS ligados ao computador | Planejado |
| Cenários | Troca automática de perfil por aplicativo, tomada ou bateria | Planejado |

## Como será feito

- **Serviço do sistema** com o mínimo de permissões, que conversa com o kernel Linux pelas interfaces públicas dele. Só ele mexe no hardware, e só dentro dos limites que o próprio equipamento informa.
- **Interface gráfica** separada, sem acesso de administrador.
- **Detecção do equipamento**: só aparece o que aquele modelo realmente aceita.
- **Pacotes** `.deb` (Debian, Ubuntu e derivados) e `.rpm` (Fedora). Flatpak para a interface em uma etapa seguinte.

Primeiro equipamento de testes: ROG Flow Z13 (2022, i9-12900H e RTX 3050 Ti).

## Andamento

- [x] Nome, escopo e página do projeto
- [ ] Levantamento do que cada modelo expõe no kernel
- [ ] Serviço do sistema e leitura dos sensores
- [ ] Perfis, ventoinhas e energia
- [ ] Interface gráfica
- [ ] GPU, iluminação e periféricos
- [ ] Pacotes para Debian e Fedora

## Projetos relacionados

[asusctl](https://github.com/OpenGamingCollective/asusctl), [g-helper-linux](https://github.com/utajum/g-helper-linux) e [OpenRGB](https://gitlab.com/CalcProgrammer1/OpenRGB) já cobrem partes importantes desse caminho. O foco aqui é reunir tudo em uma interface só, com pacotes para Debian e Fedora e o mínimo de permissões, aproveitando o que já funciona.

## Aviso

Projeto independente, sem vínculo, patrocínio ou aprovação da ASUS. ASUS, ROG, Armoury Crate e Aura Sync são marcas da ASUSTeK Computer Inc., citadas aqui só para indicar compatibilidade.

## Licença

[GPL-3.0](LICENSE) · Desenvolvido por [Leandro Ramos](https://github.com/ramosbiro)
