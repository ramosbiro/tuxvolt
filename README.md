![TuxVolt](imagens/capa.svg)

# TuxVolt

**Central de controle de hardware para Linux, em código aberto.** · **[Site](https://ramosbiro.github.io/tuxvolt/)** · [English](README.en.md)

> 🚧 **Em desenvolvimento, fase inicial (dezembro de 2026).** Ainda não há versão para baixar. Esta página mostra o objetivo, o escopo e o andamento.

## Por que existe

No Windows, cada fabricante tem o seu programa para controlar desempenho, ventoinhas, energia e iluminação. No Linux, quase nenhum deles existe, e é preciso juntar várias ferramentas. O TuxVolt quer reunir tudo em um só lugar, com interface gráfica completa e em português.

## Como funciona

- **Painel geral, para qualquer PC:** processador, memória, placa de vídeo, discos, temperaturas, ventoinhas, consumo e bateria em tempo real, conforme o que o equipamento informa ao Linux.
- **Arsenais, um módulo por marca:** cada um traz os controles daquele fabricante. O programa detecta o equipamento e mostra só o que ele aceita.

O painel mostra o hardware de qualquer PC; o controle vale para os modelos compatíveis, que serão listados aqui conforme forem testados.

## Plano

| Etapa | Arsenal | Escopo | Situação |
|---|---|---|---|
| 1 | Painel geral | Informações e sensores de qualquer PC | Planejado |
| 2 | ASUS | Perfis de desempenho, curvas de ventoinha, energia, bateria, teclado e iluminação | Planejado |
| 3 | Placas de vídeo | NVIDIA, depois AMD e Intel | Planejado |
| 4 | Iluminação | Várias marcas, em integração com o OpenRGB | Planejado |
| 5 | Outras marcas | Lenovo, MSI, Gigabyte, Dell, HP e as que a comunidade puder testar | Planejado |

Primeiro equipamento de testes: ASUS ROG Flow Z13 (2022, i9-12900H e RTX 3050 Ti).

## Como será feito

- **Serviço do sistema** com o mínimo de permissões, que conversa com o kernel Linux pelas interfaces públicas dele. Só ele mexe no hardware, e só dentro dos limites que o próprio equipamento informa.
- **Interface gráfica** separada, sem acesso de administrador.
- **Nenhum controle sem teste:** um módulo só libera comandos nos modelos em que já foram conferidos.
- **Pacotes** `.deb` (Debian, Ubuntu e derivados) e `.rpm` (Fedora). Flatpak para a interface em uma etapa seguinte.

## Projetos relacionados

[asusctl](https://github.com/OpenGamingCollective/asusctl), [g-helper-linux](https://github.com/utajum/g-helper-linux) e [OpenRGB](https://gitlab.com/CalcProgrammer1/OpenRGB) já cobrem partes importantes desse caminho. O foco aqui é reunir tudo em uma interface só, para várias marcas, aproveitando o que já funciona.

## Ajustes avançados: por sua conta e risco

Overclock, limites de potência e controle manual de ventoinhas podem causar instabilidade, perda de dados, desgaste ou dano ao equipamento, e podem afetar a garantia do fabricante. Quem usa decide e assume esse risco. O programa vai pedir que você leia e aceite este aviso antes do primeiro ajuste avançado, vai manter o texto nas configurações e vai oferecer a volta ao padrão de fábrica a qualquer momento. O software é fornecido sem garantia, nos termos da GPL-3.0.

## Aviso

Projeto independente, sem vínculo, patrocínio ou aprovação de nenhum fabricante. As marcas citadas pertencem aos seus donos e aparecem aqui só para indicar compatibilidade.

## Licença

[GPL-3.0](LICENSE) · Desenvolvido por [Leandro Ramos](https://github.com/ramosbiro)
