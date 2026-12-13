(function (blocks, element, components, blockEditor) {
  var el = element.createElement;
  var titles = window.rigmatchTitles || [{ value: 'cyberpunk', label: 'Cyberpunk 2077' }];

  blocks.registerBlockType('rigmatch/card', {
    edit: function (props) {
      return el(
        'div',
        blockEditor.useBlockProps({ className: 'rigmatch-editor-card' }),
        el('p', null, 'RigMatch card'),
        el(components.SelectControl, {
          label: 'Title',
          value: props.attributes.id || 'cyberpunk',
          options: titles,
          onChange: function (value) {
            props.setAttributes({ id: value });
          },
        }),
        el('p', null, 'Visitors get a browser estimate or can type a PC. Their hardware is not stored.')
      );
    },
    save: function () {
      return null;
    },
  });
}(window.wp.blocks, window.wp.element, window.wp.components, window.wp.blockEditor));
