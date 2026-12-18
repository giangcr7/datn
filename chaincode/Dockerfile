FROM hyperledger/fabric-nodeenv:2.5

WORKDIR /usr/src/app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY dist ./dist

ENV PORT=9999
EXPOSE 9999

CMD ["sh", "-c", "./node_modules/.bin/fabric-chaincode-node server --chaincode-address=${CHAINCODE_SERVER_ADDRESS:-0.0.0.0:9999} --chaincode-id=${CHAINCODE_ID}"]
