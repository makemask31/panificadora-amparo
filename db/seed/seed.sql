-- Carga inicial: dados reais da proposta "STS x Panificadora Amparo" (montados a partir do perfil
-- @panificadoraamparo). Nomes e descrições precisam ser confirmados com a padaria.
-- Nenhum preço foi informado: preco_centavos fica NULL ("Sob consulta") para a padaria preencher no painel.
-- Idempotente e "só cria": ids fixos + INSERT OR IGNORE. Rodar de novo nunca sobrescreve o que a padaria
-- editou no painel (e por isso correções feitas aqui não chegam a um banco que já tem a linha).
-- Cada comando termina com ";" no fim da linha.

INSERT OR IGNORE INTO categorias (id, nome, slug, exibicao, ordem) VALUES
  (1, 'Destaques', 'destaques', 'carrossel', 1),
  (2, 'Bolos', 'bolos', 'lista', 2),
  (3, 'Doces e sobremesas', 'doces-e-sobremesas', 'lista', 3),
  (4, 'Salgados', 'salgados', 'lista', 4),
  (5, 'Pães', 'paes', 'lista', 5),
  (6, 'Biscoitos', 'biscoitos', 'lista', 6);

INSERT OR IGNORE INTO grupos_opcao (id, nome, min_escolhas, max_escolhas) VALUES
  (1, 'Tamanho', 1, 1),
  (2, 'Embalagem', 1, 1),
  (3, 'Porção', 1, 1);

INSERT OR IGNORE INTO opcoes (id, grupo_id, nome, ordem) VALUES
  (1, 1, 'Pequeno', 1),
  (2, 1, 'Médio', 2),
  (3, 1, 'Grande', 3),
  (4, 1, 'Sob medida (a combinar)', 4),
  (5, 2, 'Unidade', 1),
  (6, 2, 'Caixinha para presente', 2),
  (7, 3, 'Fatia', 1),
  (8, 3, 'Inteiro', 2);

INSERT OR IGNORE INTO produtos (id, categoria_id, nome, descricao, composicao, medida, foto, sob_encomenda, ordem) VALUES
  (1, 1, 'Morango do amor', 'Morango fresco coberto com calda brilhante, pronto para presentear ou adoçar o dia.', 'Morango · Calda caramelizada', 'unidade', '/img/produtos/morango.webp', 0, 1),
  (2, 1, 'Sonho de creme', 'Massa macia, polvilhada com açúcar e recheada com creme.', 'Massa de sonho · Creme · Açúcar', 'unidade', '/img/produtos/sonho.webp', 0, 2),
  (3, 1, 'Torta banoffee', 'Torta de banana com doce de leite, chantilly e cacau por cima.', 'Banana · Doce de leite · Chantilly · Cacau', 'fatia ou inteira', '/img/produtos/banoffee.webp', 0, 3),
  (4, 1, 'Bolo suave de limão com doce de leite', 'Bolo leve de limão com doce de leite e cobertura decorada.', 'Limão · Doce de leite · Cobertura', 'sob encomenda', '/img/produtos/bolo-limao.webp', 1, 4),
  (5, 2, 'Bolo de chocolate com cerejas', 'Bolo retangular com chantilly de chocolate, raspas e cerejas por cima.', 'Chocolate · Chantilly · Cerejas', 'sob encomenda', '/img/produtos/bolo-cerejas.webp', 1, 1),
  (6, 2, 'Bolo com cobertura de chocolate', 'Bolo fofinho com cobertura brilhante de chocolate.', 'Massa · Cobertura de chocolate', 'sob encomenda', '/img/produtos/bolo-cobertura.webp', 1, 2),
  (7, 2, 'Bolo de chocolate com granulado', 'Bolo em formato de anel, coberto de granulado.', 'Chocolate · Granulado', 'sob encomenda', '/img/produtos/bolo-granulado.webp', 1, 3),
  (8, 2, 'Bolo confeitado', 'Bolo redondo com granulado, rosetas amarelas e cerejas.', 'Granulado · Rosetas · Cerejas', 'sob encomenda', '/img/produtos/bolo-confeitado.webp', 1, 4),
  (9, 2, 'Bolo de chantilly com ameixa', 'Bolo branco com chantilly, ameixas e crocante por cima.', 'Chantilly · Ameixa · Crocante', 'sob encomenda', '/img/produtos/bolo-ameixa.webp', 1, 5),
  (10, 2, 'Bolo com raspas de chocolate', 'Cobertura de chocolate, raspas de chocolate branco e cerejas.', 'Chocolate · Chocolate branco · Cerejas', 'sob encomenda', '/img/produtos/bolo-raspas.webp', 1, 6),
  (11, 3, 'Pudim', 'Pudim cremoso com calda de caramelo.', 'Leite condensado · Caramelo', 'fatia ou inteiro', '/img/produtos/pudim.webp', 0, 1),
  (12, 3, 'Mousse de maracujá', 'Copinho cremoso de mousse de maracujá, com sementes por cima.', 'Maracujá · Creme', 'copinho', '/img/produtos/mousse.webp', 0, 2),
  (13, 3, 'Brownie', 'Brownie de chocolate com casquinha crocante.', 'Chocolate', 'unidade', '/img/produtos/brownie.webp', 0, 3),
  (14, 3, 'Docinhos confeitados', 'Docinhos finos com cobertura cremosa, cereja e crocante.', 'Cobertura cremosa · Cereja · Crocante', 'unidade', '/img/produtos/docinhos.webp', 0, 4),
  (15, 3, 'Cookie de gotas de chocolate', 'Cookie dourado com gotas de chocolate.', 'Massa amanteigada · Gotas de chocolate', 'unidade', '/img/produtos/cookie.webp', 0, 5),
  (16, 4, 'Sanduíche comprido', 'Pão comprido recheado, com folhas, cenoura, queijo e tomate-cereja.', 'Pão · Folhas · Cenoura · Queijo', 'sob encomenda', '/img/produtos/sanduiche.webp', 1, 1),
  (17, 4, 'Espetinho empanado', 'Salgado empanado e frito, servido no espeto.', 'Empanado · Fritura', 'unidade', '/img/produtos/espetinho.webp', 0, 2),
  (18, 4, 'Torta salgada', 'Torta salgada decorada com batata palha, cenoura e azeitonas.', 'Batata palha · Cenoura · Azeitonas', 'sob encomenda', '/img/produtos/torta-salgada.webp', 1, 3),
  (19, 4, 'Enrolado de queijo', 'Pão enrolado com queijo ralado por cima.', 'Massa · Queijo', 'unidade', '/img/produtos/enrolado.webp', 0, 4),
  (20, 4, 'Pizza', 'Sabores e tamanhos a definir com a padaria.', NULL, 'sob encomenda', NULL, 1, 5),
  (21, 5, 'Croissant', 'Croissant folhado e dourado.', 'Massa folhada', 'unidade', '/img/produtos/croissant.webp', 0, 1),
  (22, 5, 'Chocotone', 'Massa fofinha com gotas de chocolate.', 'Massa · Gotas de chocolate', 'unidade', '/img/produtos/chocotone.webp', 0, 2),
  (23, 5, 'Rolinho de coco', 'Rolinho de massa doce com coco ralado por cima.', 'Massa doce · Coco', 'unidade', '/img/produtos/rolinho.webp', 0, 3),
  (24, 5, 'Pãozinho dourado', 'Pãozinho macio, com casquinha dourada.', 'Massa de pão', 'unidade', '/img/produtos/pao-dourado.webp', 0, 4),
  (25, 6, 'Biscoitos de chocolate', 'Biscoitos com cobertura de chocolate, para encomenda.', 'Biscoito · Chocolate', 'sob encomenda', NULL, 1, 1),
  (26, 6, 'Biscoitos de maisena', 'Biscoitos de maisena, para encomenda.', 'Maisena', 'sob encomenda', NULL, 1, 2);

-- Opções de encomenda da proposta: Tamanho (bolos, sanduíche, torta, pizza), Embalagem (morango), Porção (banoffee, pudim).
INSERT OR IGNORE INTO produto_grupos_opcao (produto_id, grupo_id, ordem) VALUES
  (1, 2, 1),
  (3, 3, 1),
  (4, 1, 1),
  (5, 1, 1),
  (6, 1, 1),
  (7, 1, 1),
  (8, 1, 1),
  (9, 1, 1),
  (10, 1, 1),
  (11, 3, 1),
  (16, 1, 1),
  (18, 1, 1),
  (20, 1, 1);
