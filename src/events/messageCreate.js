const { handleTypedAnswer } = require('../utils/verifyFlow');

module.exports = {
  name: 'messageCreate',
  async execute(message) {
    try {
      await handleTypedAnswer(message);
    } catch (error) {
      console.error(error);
    }
  },
};
